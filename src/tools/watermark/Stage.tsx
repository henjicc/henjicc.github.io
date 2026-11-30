import { Check, ClipboardPaste, FolderOpen, Plus, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsMobile } from "~/shell/media";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";
import { toast } from "~/ui/sonner";
import { clickImage, enterSelectMode, exitSelectMode, patchSettings, removeImages, syncToSelected, toggleSelectAll } from "./actions";
import { createGpuPreviewSurface, initGpuCore, isWebGpuReadySync, type GpuPreviewSurface } from "./gpu-render";
import { decodeAt, loadMark, PREVIEW_MAX_SIDE } from "./image";
import { fitPixels } from "./logic/output";
import { matchAnchorFromCenter, rotateByWheel, scaleSizeByWheel, tilePeriodPercent, wrapTileOffset, type DrawPlan } from "./logic/plan";
import type { Mark } from "./logic/presets";
import type { MarkSettings, SizeUnit } from "./logic/settings";
import { drawWatermarked, planFor } from "./render";
import { useLiveMark, useSession, type ImageItem } from "./store";

const LONG_PRESS_MS = 500;
const SINGLE_HIT_PAD_PX = 14;
const WHEEL_COMMIT_DELAY_MS = 120;

type Decoded = { source: CanvasImageSource; release: () => void };
// 预览位图只留最近看过的几张：每张约 10MB，图一多手机内存吃不消；切回去时重新解码很快。
const previewCache = new Map<string, Promise<Decoded>>();
const PREVIEW_CACHE_SIZE = 3;

function previewSource(item: ImageItem): Promise<Decoded> {
  let p = previewCache.get(item.id);
  if (p) {
    previewCache.delete(item.id);
  } else {
    const size = fitPixels(item.width, item.height, Infinity, PREVIEW_MAX_SIDE);
    p = decodeAt(item.decodable, size.width, size.height);
  }
  previewCache.set(item.id, p);
  while (previewCache.size > PREVIEW_CACHE_SIZE) {
    const [oldest, evicted] = previewCache.entries().next().value!;
    previewCache.delete(oldest);
    void evicted.then(
      (d) => d.release(),
      () => {},
    );
  }
  return p;
}

function useBoxSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry!.contentRect;
      setSize({ width: r.width, height: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

type DragSession =
  | {
      mode: "single";
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startCenterX: number;
      startCenterY: number;
      boxW: number;
      boxH: number;
      rotation: number;
      moved: boolean;
    }
  | {
      mode: "tile";
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startOffsetX: number;
      startOffsetY: number;
      periodX: number;
      periodY: number;
      moved: boolean;
    };

type RendererMode = "pending" | "webgpu" | "2d";

/**
 * 实时预览画布：
 * - WebGPU 可用时直接绑定可见 <canvas> 交换链（零离屏拷贝、零 await 异步延迟）；不支持或设备丢失时无缝切到 Canvas 2D。
 * - 拖拽与滚轮缩放/旋转走纯命令式 rAF 合帧直出：手势期间不写 localStorage、不触发 React 重渲染，
 *   且水印像素与虚线框/吸附线在同一帧同步更新，彻底消除阶梯跳动与滞后感。
 */
function Preview({ item, settings, unit, mark }: { item: ImageItem; settings: MarkSettings; unit: SizeUnit; mark: Mark | undefined }) {
  const [box, boxSize] = useBoxSize();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const snapXRef = useRef<HTMLSpanElement>(null);
  const snapYRef = useRef<HTMLSpanElement>(null);
  const gpuSurfaceRef = useRef<GpuPreviewSurface | null>(null);

  const [rendererMode, setRendererMode] = useState<RendererMode>(() => {
    const ready = isWebGpuReadySync();
    return ready === undefined ? "pending" : ready ? "webgpu" : "2d";
  });
  const [source, setSource] = useState<{ id: string; image: CanvasImageSource } | null>(null);
  const [markImage, setMarkImage] = useState<{ id: string; image: HTMLImageElement } | null>(null);
  const [hoverMark, setHoverMark] = useState(false);
  const [selectedMark, setSelectedMark] = useState(false);
  const [dragging, setDragging] = useState<"single" | "tile" | null>(null);

  // 高频手势期间的权威状态（不走 React state，避免每帧整树重渲染和 localStorage 同步写盘）
  const liveSettingsRef = useRef<MarkSettings>(settings);
  const dragRef = useRef<DragSession | null>(null);
  const snapRef = useRef<{ x: number | null; y: number | null }>({ x: null, y: null });
  const lastPlanRef = useRef<DrawPlan | null>(null);
  const rafRef = useRef<number | null>(null);
  const wheelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelDirtyRef = useRef(false);

  const image = source?.id === item.id ? source.image : null;
  const markId = settings.type === "image" ? (mark?.id ?? null) : null;
  const activeMarkImage = markImage && markImage.id === markId ? markImage.image : null;
  const k = boxSize.width && boxSize.height ? Math.min(boxSize.width / item.width, boxSize.height / item.height) : 0;
  const cssW = Math.floor(item.width * k);
  const cssH = Math.floor(item.height * k);

  // 把外部状态存入 ref，供 rAF 同步绘制函数零闭包过期读取
  const envRef = useRef({ item, unit, mark, image, activeMarkImage, cssW, cssH, rendererMode, hoverMark, selectedMark });
  useLayoutEffect(() => {
    envRef.current = { item, unit, mark, image, activeMarkImage, cssW, cssH, rendererMode, hoverMark, selectedMark };
    if (!dragRef.current) {
      liveSettingsRef.current = wheelDirtyRef.current
        ? { ...settings, size: liveSettingsRef.current.size, rotation: liveSettingsRef.current.rotation }
        : settings;
      lastPlanRef.current = null;
    }
  });

  // 探测 WebGPU 可用性（全局单例，仅首次异步）
  useEffect(() => {
    if (rendererMode !== "pending") return;
    let live = true;
    void initGpuCore().then((core) => {
      if (live) setRendererMode(core ? "webgpu" : "2d");
    });
    return () => {
      live = false;
    };
  }, [rendererMode]);

  // 为 WebGPU 模式下的可见 <canvas> 绑定直出交换链
  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (rendererMode !== "webgpu" || !c) {
      gpuSurfaceRef.current?.dispose();
      gpuSurfaceRef.current = null;
      return;
    }
    const surface = createGpuPreviewSurface(c, () => setRendererMode("2d"));
    if (!surface) {
      setRendererMode("2d");
      return;
    }
    gpuSurfaceRef.current = surface;
    return () => {
      surface.dispose();
      gpuSurfaceRef.current = null;
    };
  }, [rendererMode]);

  const loadedId = source?.id;
  useEffect(() => {
    if (loadedId === item.id) return;
    let live = true;
    previewSource(item).then(
      (d) => live && setSource({ id: item.id, image: d.source }),
      () => live && toast.error(`这张图预览不了：${item.name}`),
    );
    return () => {
      live = false;
    };
  }, [item, loadedId]);

  useEffect(() => {
    if (!mark || !markId) return;
    let live = true;
    void loadMark(mark).then((img) => live && setMarkImage({ id: mark.id, image: img }));
    return () => {
      live = false;
    };
  }, [mark, markId]);

  /** 同步绘制当前帧：WebGPU 像素 + 虚线选框 + 吸附线在同一帧同相位更新，零滞后。 */
  const paintNow = useCallback(() => {
    rafRef.current = null;
    const c = canvasRef.current;
    const env = envRef.current;
    if (!c || !env.image || !env.cssW || !env.cssH || env.rendererMode === "pending") return;

    const cur = liveSettingsRef.current;
    const isGpu = env.rendererMode === "webgpu" && gpuSurfaceRef.current !== null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = fitPixels(Math.round(env.cssW * dpr), Math.round(env.cssH * dpr), Infinity, PREVIEW_MAX_SIDE);
    const scale = px.width / env.item.width;
    const plan = planFor(cur, env.item, env.unit, cur.type === "image" ? env.mark : undefined, { skipTileCenters: isGpu });
    lastPlanRef.current = plan;

    if (isGpu) {
      const ok = gpuSurfaceRef.current!.draw(px.width, px.height, env.image, plan, scale, env.activeMarkImage);
      if (!ok) {
        setRendererMode("2d");
        return;
      }
    } else {
      if (c.width !== px.width || c.height !== px.height) {
        c.width = px.width;
        c.height = px.height;
      }
      const ctx = c.getContext("2d");
      if (ctx) drawWatermarked(ctx, env.image, plan, scale, env.activeMarkImage);
    }

    // 同帧同步虚线选框 DOM，保证选框与 GPU 渲染出的水印像素 0px 错位
    const ov = overlayRef.current;
    if (ov) {
      const showBox = cur.position !== "tile" && plan?.centers[0] && (dragRef.current?.mode === "single" || env.hoverMark || env.selectedMark);
      if (showBox && plan?.centers[0]) {
        const left = (plan.centers[0].x / env.item.width) * env.cssW;
        const top = (plan.centers[0].y / env.item.height) * env.cssH;
        const width = (plan.box.width / env.item.width) * env.cssW + 14;
        const height = (plan.box.height / env.item.height) * env.cssH + 10;
        ov.style.display = "block";
        ov.style.left = `${left}px`;
        ov.style.top = `${top}px`;
        ov.style.width = `${width}px`;
        ov.style.height = `${height}px`;
        ov.style.rotate = `${cur.rotation}deg`;
        ov.style.borderColor = dragRef.current?.mode === "single" || env.selectedMark ? "rgba(244,244,245,0.82)" : "rgba(244,244,245,0.48)";
        ov.style.backgroundColor = dragRef.current?.mode === "single" ? "rgba(244,244,245,0.04)" : "transparent";
      } else {
        ov.style.display = "none";
      }
    }

    const sx = snapXRef.current;
    if (sx) {
      if (dragRef.current?.mode === "single" && snapRef.current.x !== null) {
        sx.style.display = "block";
        sx.style.left = `${snapRef.current.x * 100}%`;
      } else {
        sx.style.display = "none";
      }
    }
    const sy = snapYRef.current;
    if (sy) {
      if (dragRef.current?.mode === "single" && snapRef.current.y !== null) {
        sy.style.display = "block";
        sy.style.top = `${snapRef.current.y * 100}%`;
      } else {
        sy.style.display = "none";
      }
    }
  }, []);

  const schedulePaint = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(paintNow);
  }, [paintNow]);

  // 常规 React 状态变化（换图、调侧栏控件、尺寸变化、切换渲染模式）时重绘一帧
  useEffect(() => {
    schedulePaint();
  }, [schedulePaint, image, cssW, cssH, settings, unit, mark, activeMarkImage, rendererMode, hoverMark, selectedMark]);

  const flushWheelCommit = useCallback(() => {
    if (wheelTimerRef.current) {
      clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = null;
    }
    if (!wheelDirtyRef.current) return;
    wheelDirtyRef.current = false;
    const cur = liveSettingsRef.current;
    useLiveMark.setState({ draft: null });
    patchSettings({ size: cur.size, rotation: cur.rotation });
  }, []);

  // 切图或卸载前把未落盘的滚轮改动先提交并清理 rAF
  useEffect(() => {
    return () => {
      flushWheelCommit();
      useLiveMark.setState({ draft: null });
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [item.id, flushWheelCommit]);

  const getActivePlan = useCallback(() => {
    if (lastPlanRef.current) return lastPlanRef.current;
    const env = envRef.current;
    const cur = liveSettingsRef.current;
    const plan = planFor(cur, env.item, env.unit, cur.type === "image" ? env.mark : undefined, { skipTileCenters: env.rendererMode === "webgpu" });
    lastPlanRef.current = plan;
    return plan;
  }, []);

  const hitSingleMark = useCallback(
    (clientX: number, clientY: number, el: HTMLCanvasElement): boolean => {
      const cur = liveSettingsRef.current;
      const plan = getActivePlan();
      const env = envRef.current;
      if (cur.position === "tile" || !plan?.centers[0] || !env.cssW || !env.cssH) return false;
      const rect = el.getBoundingClientRect();
      const cx = (plan.centers[0].x / env.item.width) * env.cssW;
      const cy = (plan.centers[0].y / env.item.height) * env.cssH;
      const bw = (plan.box.width / env.item.width) * env.cssW;
      const bh = (plan.box.height / env.item.height) * env.cssH;
      const dx = clientX - rect.left - cx;
      const dy = clientY - rect.top - cy;
      const rad = (cur.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      return Math.abs(lx) <= bw / 2 + SINGLE_HIT_PAD_PX && Math.abs(ly) <= bh / 2 + SINGLE_HIT_PAD_PX;
    },
    [getActivePlan],
  );

  // 非 passive 滚轮监听：悬停/选中单水印，或平铺模式下悬停画布时，滚轮缩放大小，Shift + 滚轮旋转角度
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      const env = envRef.current;
      const cur = liveSettingsRef.current;
      if (!env.image || !getActivePlan()) return;
      const isTile = cur.position === "tile";
      const active = isTile || env.selectedMark || hitSingleMark(e.clientX, e.clientY, c);
      if (!active) return;

      e.preventDefault();
      // Windows / macOS 按住 Shift 滚轮时浏览器常把纵向 deltaY 转成 deltaX
      const rawDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (!rawDelta) return;
      const steps = Math.max(-3, Math.min(3, -rawDelta / 100));

      const next: MarkSettings = e.shiftKey
        ? { ...cur, rotation: rotateByWheel(cur.rotation, steps) }
        : { ...cur, size: scaleSizeByWheel(cur.size, env.unit, steps) };

      liveSettingsRef.current = next;
      wheelDirtyRef.current = true;
      lastPlanRef.current = null;
      useLiveMark.setState({ draft: next });
      schedulePaint();

      if (wheelTimerRef.current) clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = setTimeout(flushWheelCommit, WHEEL_COMMIT_DELAY_MS);
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [rendererMode, getActivePlan, hitSingleMark, schedulePaint, flushWheelCommit]);

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || !cssW || !cssH) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== e.currentTarget) {
      document.activeElement.blur();
    }
    flushWheelCommit();
    const cur = liveSettingsRef.current;
    const plan = getActivePlan();
    if (!plan) return;

    if (cur.position === "tile") {
      e.currentTarget.setPointerCapture(e.pointerId);
      const { periodX, periodY } = tilePeriodPercent(item.width, item.height, plan.box.width, plan.box.height, cur.spacingX, cur.spacingY);
      dragRef.current = {
        mode: "tile",
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startOffsetX: cur.offsetX,
        startOffsetY: cur.offsetY,
        periodX,
        periodY,
        moved: false,
      };
      setDragging("tile");
      return;
    }

    const center = plan.centers[0];
    if (center && hitSingleMark(e.clientX, e.clientY, e.currentTarget)) {
      setSelectedMark(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        mode: "single",
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startCenterX: center.x,
        startCenterY: center.y,
        boxW: plan.box.width,
        boxH: plan.box.height,
        rotation: plan.rotation,
        moved: false,
      };
      setDragging("single");
    } else if (selectedMark) {
      setSelectedMark(false);
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    if (!d) {
      if (liveSettingsRef.current.position !== "tile" && e.pointerType === "mouse") {
        const hit = hitSingleMark(e.clientX, e.clientY, e.currentTarget);
        if (hit !== hoverMark) setHoverMark(hit);
      }
      return;
    }
    if (e.pointerId !== d.pointerId || !cssW || !cssH) return;
    const dxCss = e.clientX - d.startClientX;
    const dyCss = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dxCss, dyCss) < 1.5) return;
    d.moved = true;

    const cur = liveSettingsRef.current;
    if (d.mode === "single") {
      const rawX = d.startCenterX + (dxCss / cssW) * item.width;
      const rawY = d.startCenterY + (dyCss / cssH) * item.height;
      const m = matchAnchorFromCenter(item.width, item.height, d.boxW, d.boxH, d.rotation, rawX, rawY, !e.altKey);
      snapRef.current = { x: m.snapX, y: m.snapY };
      const next: MarkSettings = { ...cur, position: m.cell, offsetX: m.offsetX, offsetY: m.offsetY };
      liveSettingsRef.current = next;
      lastPlanRef.current = null;
      useLiveMark.setState({ draft: next });
      schedulePaint();
      return;
    }

    const deltaPctX = (dxCss / cssW) * 100;
    const deltaPctY = (dyCss / cssH) * 100;
    const next: MarkSettings = {
      ...cur,
      offsetX: wrapTileOffset(d.startOffsetX + deltaPctX, d.periodX),
      offsetY: wrapTileOffset(d.startOffsetY + deltaPctY, d.periodY),
    };
    liveSettingsRef.current = next;
    lastPlanRef.current = null;
    useLiveMark.setState({ draft: next });
    schedulePaint();
  }

  function endDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    dragRef.current = null;
    snapRef.current = { x: null, y: null };
    setDragging(null);
    useLiveMark.setState({ draft: null });
    if (d.moved) {
      const cur = liveSettingsRef.current;
      patchSettings({ position: cur.position, offsetX: cur.offsetX, offsetY: cur.offsetY });
    }
    schedulePaint();
  }

  const isTile = settings.position === "tile";
  const cursorClass = dragging ? "cursor-grabbing" : isTile ? "cursor-grab" : hoverMark ? "cursor-grab" : "cursor-default";

  return (
    <div ref={box} className="relative grid min-h-0 min-w-0 flex-1 place-items-center">
      <div className={cn("relative", !image && "invisible")} style={{ width: cssW || undefined, height: cssH || undefined }}>
        <canvas
          key={rendererMode}
          ref={canvasRef}
          role="img"
          aria-label={`预览：${item.name}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current && hoverMark) setHoverMark(false);
          }}
          className={cn("block size-full touch-none rounded-sm shadow-float ring-1 ring-line select-none", cursorClass)}
        />

        {/* 单水印悬停/选中/拖动时的精致虚线框（与 GPU 绘制同帧同步） */}
        <div
          ref={overlayRef}
          aria-hidden
          style={{ display: "none" }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] border border-dashed"
        />

        {/* 磁性吸附参考线（仅贴近九宫格锚点轴线时轻轻闪现） */}
        <span ref={snapXRef} aria-hidden style={{ display: "none" }} className="pointer-events-none absolute inset-y-0 w-px bg-sky/70" />
        <span ref={snapYRef} aria-hidden style={{ display: "none" }} className="pointer-events-none absolute inset-x-0 h-px bg-sky/70" />
      </div>
    </div>
  );
}

function Thumbs({ onAdd }: { onAdd: () => void }) {
  const { images, currentId, selected, selectMode } = useSession();
  const mobile = useIsMobile();
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; fired: boolean } | null>(null);

  function startPress(id: string) {
    const state = {
      fired: false,
      timer: setTimeout(() => {
        state.fired = true;
        enterSelectMode(id);
      }, LONG_PRESS_MS),
    };
    press.current = state;
  }
  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
  }

  const multi = images.length > 1;
  const count = selected.length;
  const others = selected.filter((id) => id !== currentId).length;

  return (
    <div className={cn("grid gap-2", mobile ? "order-first" : "")}>
      <div className="flex items-center justify-center gap-2.5 overflow-x-auto px-1 py-1">
        <ul aria-label="已打开的图片" className="m-0 flex list-none items-center gap-2.5 p-0">
          {images.map((im, i) => {
            const isSelected = selected.includes(im.id);
            const active = im.id === currentId;
            return (
              <li key={im.id} className="group relative flex-none">
                <button
                  type="button"
                  aria-label={`第 ${i + 1} 张：${im.name}`}
                  aria-current={active ? "true" : undefined}
                  aria-pressed={multi ? isSelected : undefined}
                  onPointerDown={(e) => e.pointerType !== "mouse" && startPress(im.id)}
                  onPointerUp={cancelPress}
                  onPointerLeave={cancelPress}
                  onPointerCancel={cancelPress}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={(e) => {
                    if (press.current?.fired) {
                      press.current = null;
                      return;
                    }
                    clickImage(im.id, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey });
                  }}
                  className={cn(
                    "press focus-ring relative grid h-13 w-[74px] cursor-pointer place-items-center overflow-hidden rounded-sm bg-surface p-0 transition-[opacity,box-shadow,scale] duration-(--dur-quick) ease-out select-none [-webkit-touch-callout:none]",
                    active ? "opacity-100 ring-2 ring-ink" : "opacity-65 ring-1 ring-line-strong hover:opacity-100",
                  )}
                >
                  <img src={im.thumb} alt="" draggable={false} className="size-full object-cover" />
                  {isSelected ? (
                    <span aria-hidden className="absolute top-1 left-1 grid size-[18px] place-items-center rounded-full bg-ink text-ground shadow-[0_0_0_2px_var(--ground)]">
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
                {/* 悬停在缩略图上时右上角浮现 ×，直接移除这张图片 */}
                <button
                  type="button"
                  aria-label={`移除 ${im.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeImages([im.id]);
                  }}
                  className={cn(
                    "focus-ring absolute top-1 right-1 z-1 grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-[#090909]/85 p-0 text-ink ring-1 ring-line-strong transition-[opacity,scale,background-color,color] duration-(--dur-quick) ease-out hover:bg-ink hover:text-ground",
                    mobile
                      ? active
                        ? "opacity-90"
                        : "opacity-0 group-focus-within:opacity-100"
                      : "scale-90 opacity-0 group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:scale-100 group-hover:opacity-100",
                  )}
                >
                  <X aria-hidden className="size-3" strokeWidth={2.5} />
                </button>
              </li>
            );
          })}
        </ul>

        {/* 胶卷最右侧的 + 占位，点击添加更多图片 */}
        <button
          type="button"
          aria-label="添加图片"
          onClick={onAdd}
          className="press focus-ring grid h-13 w-[74px] flex-none cursor-pointer place-items-center rounded-sm border border-dashed border-line-strong bg-transparent text-ink-muted transition-[border-color,color,background-color,scale] duration-(--dur-quick) ease-out hover:border-ink/45 hover:bg-mist hover:text-ink"
        >
          <Plus aria-hidden className="size-4" />
        </button>
      </div>

      {multi ? (
        <div className="flex flex-wrap items-center justify-center gap-1">
          {mobile ? (
            <Button size="sm" variant={selectMode ? "secondary" : "ghost"} onClick={() => (selectMode ? exitSelectMode() : useSession.setState({ selectMode: true }))}>
              {selectMode ? "完成" : "多选"}
            </Button>
          ) : null}
          {!mobile || selectMode ? (
            <Button size="sm" variant="ghost" onClick={toggleSelectAll}>
              {count === images.length ? "取消全选" : "全选"}
            </Button>
          ) : null}
          {others ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const n = syncToSelected();
                toast.success(`已把当前设置用到 ${n} 张图`);
              }}
            >
              同步设置
            </Button>
          ) : null}
          {count && !mobile ? <span className="px-2 font-num text-timecode text-ink-muted tabular-nums">已选 {count} 张</span> : null}
        </div>
      ) : null}
    </div>
  );
}

export function Stage({
  item,
  settings,
  unit,
  mark,
  onOpen,
  onPaste,
}: {
  item: ImageItem | null;
  settings: MarkSettings;
  unit: SizeUnit;
  mark: Mark | undefined;
  onOpen: () => void;
  onPaste: () => void;
}) {
  const hasImages = useSession((s) => s.images.length > 0);
  if (!item) {
    return (
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="primary" size="lg" onClick={onOpen}>
          <FolderOpen aria-hidden />
          打开图片
        </Button>
        <Button variant="ghost" size="lg" className="text-ink hover:not-disabled:bg-mist-strong" onClick={onPaste}>
          <ClipboardPaste aria-hidden />
          粘贴图片
        </Button>
      </div>
    );
  }
  return (
    <div className="relative flex size-full min-h-0 flex-col gap-4">
      <Preview item={item} settings={settings} unit={unit} mark={mark} />
      {hasImages ? <Thumbs onAdd={onOpen} /> : null}
    </div>
  );
}
