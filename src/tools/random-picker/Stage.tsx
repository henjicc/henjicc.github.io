import { Maximize, Minimize, Shuffle, Square } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsMobile } from "~/shell/media";
import { Button } from "~/ui/button";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import { isFxGpuReadySync, mountCanvas2dFx, mountGpuFx, warmUpFxGpu, type FxController, type ShakeCallback } from "./gpu-fx";

type FxRendererMode = "pending" | "webgpu" | "2d";

/** 全出血铺满舞台的 WebGPU 礼花与加速动效层（静止时 0% GPU 休眠，支持三连爆同帧镜头震动回调）。 */
function FxBackdrop({
  enabled,
  running,
  revealKey,
  onShake,
}: {
  enabled: boolean;
  running: boolean;
  revealKey: number;
  onShake: ShakeCallback;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<FxController | null>(null);
  const shakeRef = useRef(onShake);
  useLayoutEffect(() => {
    shakeRef.current = onShake;
  });
  const [mode, setMode] = useState<FxRendererMode>(() => {
    const ready = isFxGpuReadySync();
    return ready === undefined ? "pending" : ready ? "webgpu" : "2d";
  });

  useEffect(() => {
    if (mode !== "pending") return;
    let live = true;
    void warmUpFxGpu().then((ok) => {
      if (live) setMode(ok ? "webgpu" : "2d");
    });
    return () => {
      live = false;
    };
  }, [mode]);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    const wrap = wrapRef.current;
    if (!c || !wrap || mode === "pending") return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.round(wrap.clientWidth * dpr));
    const h = Math.max(2, Math.round(wrap.clientHeight * dpr));
    c.width = w;
    c.height = h;

    const forwardShake: ShakeCallback = (tx, ty, rot) => shakeRef.current(tx, ty, rot);
    const ctrl = mode === "webgpu" ? mountGpuFx(c, enabled, forwardShake, () => setMode("2d")) : mountCanvas2dFx(c, enabled, forwardShake);
    if (!ctrl) {
      setMode("2d");
      return;
    }
    ctrlRef.current = ctrl;
    ctrl.resize(w, h, dpr);
    ctrl.setRunning(running);

    const ro = new ResizeObserver(([entry]) => {
      const r = entry!.contentRect;
      const curDpr = Math.min(2, window.devicePixelRatio || 1);
      ctrl.resize(r.width * curDpr, r.height * curDpr, curDpr);
    });
    ro.observe(wrap);

    return () => {
      ro.disconnect();
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // enabled/running 通过 setter 轻量同步，不重建交换链
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    ctrlRef.current?.setEnabled(enabled);
  }, [enabled]);

  useEffect(() => {
    ctrlRef.current?.setRunning(running);
  }, [running]);

  useEffect(() => {
    if (revealKey > 0) ctrlRef.current?.triggerReveal();
  }, [revealKey]);

  return (
    <div ref={wrapRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <canvas key={mode} ref={canvasRef} className="block size-full" />
    </div>
  );
}

/** 估算字符串的中文等宽字符数（汉字记 1，ASCII/数字记 0.6），确保单行大字按实际宽度铺开绝不莫名换行。 */
function visualChars(text: string): number {
  let n = 0;
  for (const ch of text) n += /[\u2e80-\uffff]/.test(ch) ? 1 : 0.6;
  return Math.max(1, n);
}

// 优先使用带真正粗体的无衬线黑体，避免 Windows 装了单字重字体时被降回细体
const HERO_FONT = '"PingFang SC", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans SC", sans-serif';

export function PickerStage({
  display,
  picked,
  fontScale,
  running,
  revealKey,
  fxEnabled,
  fullscreen,
  onToggleFullscreen,
  onToggleRun,
  onClearPicked,
}: {
  display: string;
  picked: string[];
  fontScale: number;
  running: boolean;
  revealKey: number;
  fxEnabled: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onToggleRun: () => void;
  onClearPicked: () => void;
}) {
  const mobile = useIsMobile();
  const stageShakeRef = useRef<HTMLDivElement>(null);
  const last = picked.length - 1;
  const PrimaryIcon = running ? Square : Shuffle;

  const handleShake = useCallback<ShakeCallback>((tx, ty, rot) => {
    const el = stageShakeRef.current;
    if (!el) return;
    el.style.transform = tx === 0 && ty === 0 && rot === 0 ? "" : `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${rot.toFixed(3)}deg)`;
  }, []);

  // 按当前展示字数与画布尺寸精确计算字号，并锁死最大宽不超过 86cqw，确保 12 字以内永远单行舒展不换行
  const chars = visualChars(display);
  const singleLine = chars <= 12;
  const safeWidthCqw = (84 / Math.max(2.6, chars)).toFixed(2);
  const baseCqw = (68 / Math.max(3.6, chars)).toFixed(2);
  const fontSize = singleLine
    ? `min(calc(min(${baseCqw}cqw, 22cqh) * ${fontScale / 100}), ${safeWidthCqw}cqw)`
    : `calc(min(${(88 / Math.min(18, chars)).toFixed(2)}cqw, 16cqh) * ${fontScale / 100})`;

  return (
    <div ref={stageShakeRef} className="relative grid size-full min-h-0 place-items-center overflow-hidden will-change-transform [container-type:size]">
      {/* WebGPU 满屏三连爆礼花、加色光学辉光与加速流光层 */}
      <FxBackdrop enabled={fxEnabled} running={running} revealKey={revealKey} onShake={handleShake} />

      {/* 纯净无框居中剧场：撑满整屏宽度，去掉上下横线，特粗大字居中悬浮 */}
      <div className="relative z-1 grid w-full content-center justify-items-center gap-10 px-6 text-center md:px-14">
        <div
          key={running ? "switching" : revealKey}
          aria-live={running ? "off" : "polite"}
          style={{
            fontSize,
            fontFamily: HERO_FONT,
            // 在 Windows 微软雅黑 700 基础上做极细微描边增厚，呈现大屏发布会级厚重黑体质感
            WebkitTextStroke: "0.022em currentColor",
            paintOrder: "stroke fill",
          }}
          className={cn(
            "max-w-full leading-[1.12] font-black tracking-[0.04em] text-ink select-none",
            singleLine ? "whitespace-nowrap" : "text-balance break-words",
            !running && revealKey > 0 && "animate-winner-pop",
          )}
        >
          {display}
        </div>

        {/* 桌面端右侧舞台居中操作区：开始抽取/停下 + 紧邻真全屏按钮 */}
        {!mobile ? (
          <div className="flex items-center justify-center gap-3">
            <Button variant="primary" size="lg" className="min-w-40 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.72)]" onClick={onToggleRun}>
              <PrimaryIcon aria-hidden />
              {running ? "停下" : "开始抽取"}
            </Button>
            <IconButton
              icon={fullscreen ? Minimize : Maximize}
              label={fullscreen ? "退出全屏" : "全屏"}
              size="lg"
              onClick={onToggleFullscreen}
              className="border border-line-strong bg-[#121212]/72 text-ink backdrop-blur-md hover:bg-mist-strong"
            />
          </div>
        ) : null}

        {/* 已抽到历史名单（极简居中，桌面附轻巧清空按钮） */}
        <div className="flex min-h-[30px] max-w-[780px] flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <div aria-label="已抽到" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {picked.map((n, i) => (
              <span
                key={`${i}-${n}`}
                className={cn(
                  "text-ui font-bold transition-colors duration-(--dur-base)",
                  i === last ? "text-ink" : "text-ink-muted",
                )}
              >
                {n}
              </span>
            ))}
          </div>
          {!mobile && picked.length > 0 && !running ? (
            <Button variant="ghost" size="sm" className="text-ink-faint hover:text-ink" onClick={onClearPicked}>
              清空记录
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
