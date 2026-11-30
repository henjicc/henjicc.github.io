import { Maximize, Minimize, Shuffle, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useIsMobile } from "~/shell/media";
import { Button } from "~/ui/button";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import { isFxGpuReadySync, mountCanvas2dFx, mountGpuFx, warmUpFxGpu, type EffectId, type FxController } from "./gpu-fx";

type FxRendererMode = "pending" | "webgpu" | "2d";

/** 全出血铺满舞台的 WebGPU 特效背景层（设备不可用或丢失时自动回退 Canvas 2D）。 */
function FxBackdrop({ effect, running, revealKey }: { effect: EffectId; running: boolean; revealKey: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<FxController | null>(null);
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

    const ctrl = mode === "webgpu" ? mountGpuFx(c, effect, () => setMode("2d")) : mountCanvas2dFx(c, effect);
    if (!ctrl) {
      setMode("2d");
      return;
    }
    ctrlRef.current = ctrl;
    ctrl.resize(w, h);
    ctrl.setRunning(running);

    const ro = new ResizeObserver(([entry]) => {
      const r = entry!.contentRect;
      const curDpr = Math.min(2, window.devicePixelRatio || 1);
      ctrl.resize(r.width * curDpr, r.height * curDpr);
    });
    ro.observe(wrap);

    return () => {
      ro.disconnect();
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // effect/running 的后续变更通过轻量 setter 同步，不重建交换链
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    ctrlRef.current?.setEffect(effect);
  }, [effect]);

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

export function PickerStage({
  display,
  neighbors,
  picked,
  fontSize,
  running,
  revealKey,
  effect,
  drumView,
  fullscreen,
  onToggleFullscreen,
  onToggleRun,
  onClearPicked,
}: {
  display: string;
  neighbors: [string | null, string | null];
  picked: string[];
  fontSize: string;
  running: boolean;
  revealKey: number;
  effect: EffectId;
  drumView: boolean;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  onToggleRun: () => void;
  onClearPicked: () => void;
}) {
  const mobile = useIsMobile();
  const last = picked.length - 1;
  const PrimaryIcon = running ? Square : Shuffle;

  return (
    <div className="relative grid size-full min-h-0 place-items-center overflow-hidden [container-type:size]">
      {/* WebGPU 满屏实时特效层 */}
      <FxBackdrop effect={effect} running={running} revealKey={revealKey} />

      {/* 剧场主体内容：居中大字滚筒焦点带 + 右侧居中主按钮与全屏按钮 + 极简已抽列表 */}
      <div className="relative z-1 grid w-full max-w-[760px] content-center justify-items-center gap-8 px-6 text-center">
        <div
          className={cn(
            "relative grid w-full place-items-center border-y py-8 transition-colors duration-(--dur-base) ease-out",
            running ? "border-ink/35" : revealKey > 0 ? "border-ink/45" : "border-line-strong",
          )}
        >
          {/* 滚动时的上下滚筒候选景深 */}
          {drumView && running && neighbors[0] ? (
            <span
              aria-hidden
              className="pointer-events-none mb-2 max-w-full truncate text-[clamp(14px,2.2cqw,24px)] font-bold tracking-[0.06em] text-ink-faint/45 blur-[0.6px] select-none"
            >
              {neighbors[0]}
            </span>
          ) : null}

          <div
            key={running ? "rolling" : revealKey}
            aria-live={running ? "off" : "polite"}
            style={{ fontSize }}
            className={cn(
              "max-w-full leading-[1.08] font-bold tracking-[0.05em] break-words transition-[opacity,color,scale] duration-(--dur-quick) ease-out",
              running ? "scale-[0.98] text-ink/90" : "scale-100 text-ink",
              !running && revealKey > 0 && "animate-mist-in drop-shadow-[0_0_24px_rgba(244,244,245,0.28)]",
            )}
          >
            {display}
          </div>

          {drumView && running && neighbors[1] ? (
            <span
              aria-hidden
              className="pointer-events-none mt-2 max-w-full truncate text-[clamp(14px,2.2cqw,24px)] font-bold tracking-[0.06em] text-ink-faint/45 blur-[0.6px] select-none"
            >
              {neighbors[1]}
            </span>
          ) : null}
        </div>

        {/* 桌面端居中核心操作区：开始抽取/停下 + 紧邻真全屏按钮 */}
        {!mobile ? (
          <div className="flex items-center justify-center gap-3">
            <Button variant="primary" size="lg" className="min-w-40 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.7)]" onClick={onToggleRun}>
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
        <div className="flex min-h-[30px] max-w-[640px] flex-wrap items-center justify-center gap-x-5 gap-y-2">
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
