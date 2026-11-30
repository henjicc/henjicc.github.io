import { Check, ClipboardPaste, FolderOpen, Plus, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useIsMobile } from "~/shell/media";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";
import { toast } from "~/ui/sonner";
import { clickImage, enterSelectMode, exitSelectMode, patchSettings, removeImages, syncToSelected, toggleSelectAll } from "./actions";
import { renderWatermarkedGpu } from "./gpu-render";
import { decodeAt, loadMark, PREVIEW_MAX_SIDE } from "./image";
import { fitPixels } from "./logic/output";
import { matchAnchorFromCenter, tilePeriodPercent, wrapTileOffset } from "./logic/plan";
import type { Mark } from "./logic/presets";
import { CELL_NAMES, type MarkSettings, type SizeUnit } from "./logic/settings";
import { drawWatermarked, planFor } from "./render";
import { useSession, type ImageItem } from "./store";

const LONG_PRESS_MS = 500;
const SINGLE_HIT_PAD_PX = 14;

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

function formatSigned(v: number) {
  const r = Math.round(v * 10) / 10;
  return r > 0 ? `+${r}%` : `${r}%`;
}

/** 预览：画布按舞台大小和屏幕像素比开，优先走 WebGPU 渲染，失败自动静默回退 Canvas 2D；支持单水印直拖与平铺无限平移。 */
function Preview({ item, settings, unit, mark }: { item: ImageItem; settings: MarkSettings; unit: SizeUnit; mark: Mark | undefined }) {
  const [box, boxSize] = useBoxSize();
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderSeq = useRef(0);
  const dragRef = useRef<DragSession | null>(null);
  const [source, setSource] = useState<{ id: string; image: CanvasImageSource } | null>(null);
  const [markImage, setMarkImage] = useState<{ id: string; image: HTMLImageElement } | null>(null);
  const [hoverMark, setHoverMark] = useState(false);
  const [dragging, setDragging] = useState<"single" | "tile" | null>(null);
  const [snap, setSnap] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  const loadedId = source?.id;
  useEffect(() => {
    // 改设置时 item 会换成新对象，但图没变，不用重新取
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

  const markId = settings.type === "image" ? (mark?.id ?? null) : null;
  useEffect(() => {
    if (!mark || !markId) return;
    let live = true;
    void loadMark(mark).then((image) => live && setMarkImage({ id: mark.id, image }));
    return () => {
      live = false;
    };
  }, [mark, markId]);

  const image = source?.id === item.id ? source.image : null;
  const k = boxSize.width && boxSize.height ? Math.min(boxSize.width / item.width, boxSize.height / item.height) : 0;
  const cssW = Math.floor(item.width * k);
  const cssH = Math.floor(item.height * k);

  const plan = useMemo(
    () => (image ? planFor(settings, item, unit, settings.type === "image" ? mark : undefined) : null),
    [image, settings, item, unit, mark],
  );

  useEffect(() => {
    const c = canvas.current;
    if (!c || !image || !cssW) return;
    const seq = ++renderSeq.current;
    const frame = requestAnimationFrame(() => {
      if (seq !== renderSeq.current) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const px = fitPixels(Math.round(cssW * dpr), Math.round(cssH * dpr), Infinity, PREVIEW_MAX_SIDE);
      if (c.width !== px.width || c.height !== px.height) {
        c.width = px.width;
        c.height = px.height;
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const scale = px.width / item.width;
      const activeMark = markImage && markImage.id === markId ? markImage.image : null;
      void renderWatermarkedGpu(ctx, image, plan, scale, activeMark).then((ok) => {
        if (!ok && seq === renderSeq.current) {
          drawWatermarked(ctx, image, plan, scale, activeMark);
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [image, cssW, cssH, plan, markImage, markId, item.width]);

  const isTile = settings.position === "tile";
  const singleOverlay =
    !isTile && plan && cssW > 0 && cssH > 0 && plan.centers[0]
      ? {
          left: (plan.centers[0].x / item.width) * cssW,
          top: (plan.centers[0].y / item.height) * cssH,
          width: (plan.box.width / item.width) * cssW,
          height: (plan.box.height / item.height) * cssH,
          deg: settings.rotation,
        }
      : null;

  function hitSingleMark(clientX: number, clientY: number, el: HTMLCanvasElement): boolean {
    if (!singleOverlay) return false;
    const rect = el.getBoundingClientRect();
    const dx = clientX - rect.left - singleOverlay.left;
    const dy = clientY - rect.top - singleOverlay.top;
    const rad = (singleOverlay.deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = dx * cos + dy * sin;
    const ly = -dx * sin + dy * cos;
    return Math.abs(lx) <= singleOverlay.width / 2 + SINGLE_HIT_PAD_PX && Math.abs(ly) <= singleOverlay.height / 2 + SINGLE_HIT_PAD_PX;
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || !plan || !cssW || !cssH) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== e.currentTarget) {
      document.activeElement.blur();
    }
    if (isTile) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const { periodX, periodY } = tilePeriodPercent(item.width, item.height, plan.box.width, plan.box.height, settings.spacingX, settings.spacingY);
      dragRef.current = {
        mode: "tile",
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startOffsetX: settings.offsetX,
        startOffsetY: settings.offsetY,
        periodX,
        periodY,
        moved: false,
      };
      setDragging("tile");
      return;
    }
    const center = plan.centers[0];
    if (center && hitSingleMark(e.clientX, e.clientY, e.currentTarget)) {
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
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current;
    if (!d) {
      if (!isTile && e.pointerType === "mouse") {
        setHoverMark(hitSingleMark(e.clientX, e.clientY, e.currentTarget));
      }
      return;
    }
    if (e.pointerId !== d.pointerId || !cssW || !cssH) return;
    const dxCss = e.clientX - d.startClientX;
    const dyCss = e.clientY - d.startClientY;
    if (!d.moved && Math.hypot(dxCss, dyCss) < 2) return;
    d.moved = true;

    if (d.mode === "single") {
      const rawX = d.startCenterX + (dxCss / cssW) * item.width;
      const rawY = d.startCenterY + (dyCss / cssH) * item.height;
      const m = matchAnchorFromCenter(item.width, item.height, d.boxW, d.boxH, d.rotation, rawX, rawY, !e.altKey);
      setSnap({ x: m.snapX, y: m.snapY });
      patchSettings({ position: m.cell, offsetX: m.offsetX, offsetY: m.offsetY });
      return;
    }

    const deltaPctX = (dxCss / cssW) * 100;
    const deltaPctY = (dyCss / cssH) * 100;
    patchSettings({
      offsetX: wrapTileOffset(d.startOffsetX + deltaPctX, d.periodX),
      offsetY: wrapTileOffset(d.startOffsetY + deltaPctY, d.periodY),
    });
  }

  function endDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      dragRef.current = null;
      setDragging(null);
      setSnap({ x: null, y: null });
    }
  }

  const cursorClass = dragging ? "cursor-grabbing" : isTile && plan ? "cursor-grab" : hoverMark ? "cursor-grab" : "cursor-default";

  return (
    <div ref={box} className="relative grid min-h-0 min-w-0 flex-1 place-items-center">
      <div className={cn("relative", !image && "invisible")} style={{ width: cssW || undefined, height: cssH || undefined }}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={`预览：${item.name}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={() => {
            if (!dragRef.current) setHoverMark(false);
          }}
          className={cn("block size-full touch-none rounded-sm shadow-float ring-1 ring-line select-none", cursorClass)}
        />

        {/* 单水印悬停/拖动时的精致虚线选中框 */}
        {singleOverlay && (hoverMark || dragging === "single") ? (
          <div
            aria-hidden
            style={{
              left: singleOverlay.left,
              top: singleOverlay.top,
              width: singleOverlay.width + 14,
              height: singleOverlay.height + 10,
              rotate: `${singleOverlay.deg}deg`,
            }}
            className={cn(
              "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-[3px] border border-dashed transition-opacity duration-(--dur-quick)",
              dragging === "single" ? "border-ink/85 bg-ink/[0.04]" : "border-ink/50",
            )}
          />
        ) : null}

        {/* 磁性吸附参考线（仅单水印拖动吸附到九宫格锚点时出现） */}
        {dragging === "single" && snap.x !== null ? (
          <span aria-hidden style={{ left: `${snap.x * 100}%` }} className="pointer-events-none absolute inset-y-0 w-px bg-sky/75" />
        ) : null}
        {dragging === "single" && snap.y !== null ? (
          <span aria-hidden style={{ top: `${snap.y * 100}%` }} className="pointer-events-none absolute inset-x-0 h-px bg-sky/75" />
        ) : null}

        {/* 拖动中的轻量坐标提示，松手即隐去 */}
        {dragging ? (
          <div
            aria-hidden
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-line-strong bg-[#0b0b0b]/88 px-3 py-1 font-num text-micro text-ink backdrop-blur-sm tabular-nums"
          >
            {settings.position === "tile"
              ? `平铺偏移 ${formatSigned(settings.offsetX)}, ${formatSigned(settings.offsetY)}`
              : `${CELL_NAMES[settings.position]} · ${formatSigned(settings.offsetX)}, ${formatSigned(settings.offsetY)}`}
          </div>
        ) : null}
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
