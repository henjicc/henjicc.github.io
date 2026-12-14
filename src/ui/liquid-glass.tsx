import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cn } from "~/ui/lib/utils";

const SHADOW_PAD = 24;

type LiquidGlassProps = {
  children: ReactNode;
  /** 背后场景容器与背景图引用：传入后自动在客户端按需加载 WebGL1 液态玻璃着色器渲染真实折射、色散、菲涅尔与高斯背景模糊。 */
  sceneRef?: RefObject<HTMLElement | null>;
  imageRef?: RefObject<HTMLImageElement | null>;
  radius?: number;
  className?: string;
  innerClassName?: string;
};

/**
 * 苹果 Liquid Glass 纯白通透液态玻璃容器：
 * - 首帧 / 无 WebGL 环境回退为纯净 CSS 连续曲率毛玻璃，零闪烁且不阻塞首屏；
 * - 客户端异步挂载 WebGL1 着色器（参考 ybouane/liquidglass：双凸折射 + 轻微色散 + 菲涅尔掠射 + 多光源高光 + 6 轮高斯背景模糊 + 苹果 Squircle 连续曲率 SDF）；
 * - 静止状态 0% GPU 占用，仅在尺寸变化或悬停过渡时刷新。
 */
export function LiquidGlass({ children, sceneRef, imageRef, radius = 24, className, innerClassName }: LiquidGlassProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<{ drawGlass: (hover: number) => void } | null>(null);
  const hoverTargetRef = useRef(0);
  const hoverCurrentRef = useRef(0);
  const hoverRafRef = useRef(0);
  const [glReady, setGlReady] = useState(false);

  useEffect(() => {
    const panelEl = hostRef.current;
    const canvas = canvasRef.current;
    const heroEl = sceneRef?.current;
    const img = imageRef?.current;
    if (!panelEl || !canvas || !heroEl || !img) return;

    let alive = true;
    let resizeRaf = 0;
    let engine: { updateScene: (h: HTMLElement, p: HTMLElement, i: HTMLImageElement, r: number, hover: number) => boolean; drawGlass: (hover: number) => void; destroy: () => void } | null = null;

    const renderNow = () => {
      resizeRaf = 0;
      if (!alive || !engine) return;
      if (engine.updateScene(heroEl, panelEl, img, radius, hoverCurrentRef.current)) {
        setGlReady(true);
      }
    };

    const scheduleRender = () => {
      if (!alive || resizeRaf) return;
      resizeRaf = requestAnimationFrame(renderNow);
    };

    const ro = new ResizeObserver(scheduleRender);
    ro.observe(panelEl);
    ro.observe(heroEl);
    window.addEventListener("resize", scheduleRender, { passive: true });
    img.addEventListener("load", scheduleRender);

    void import("./liquid-glass-webgl")
      .then(({ HeroLiquidGlassEngine }) => {
        if (!alive) return;
        try {
          engine = new HeroLiquidGlassEngine(canvas);
          engineRef.current = engine;
          if (img.complete && img.naturalWidth > 0) {
            scheduleRender();
          }
        } catch {
          // WebGL 不可用时静默保留 CSS 毛玻璃回退层
        }
      })
      .catch(() => {});

    return () => {
      alive = false;
      ro.disconnect();
      window.removeEventListener("resize", scheduleRender);
      img.removeEventListener("load", scheduleRender);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
      engineRef.current = null;
      engine?.destroy();
    };
  }, [sceneRef, imageRef, radius]);

  function animateHover(target: number) {
    hoverTargetRef.current = target;
    if (!engineRef.current || hoverRafRef.current) return;
    const tick = () => {
      hoverRafRef.current = 0;
      const eng = engineRef.current;
      if (!eng) return;
      const cur = hoverCurrentRef.current;
      const next = cur + (hoverTargetRef.current - cur) * 0.22;
      if (Math.abs(hoverTargetRef.current - next) < 0.008) {
        hoverCurrentRef.current = hoverTargetRef.current;
        eng.drawGlass(hoverCurrentRef.current);
        return;
      }
      hoverCurrentRef.current = next;
      eng.drawGlass(next);
      hoverRafRef.current = requestAnimationFrame(tick);
    };
    hoverRafRef.current = requestAnimationFrame(tick);
  }

  return (
    <div
      ref={hostRef}
      onPointerEnter={() => animateHover(1)}
      onPointerLeave={() => animateHover(0)}
      className={cn("relative", className)}
    >
      {/* CSS 毛玻璃首帧回退层：WebGL 首帧落盘后平滑退隐，确保 SSR 与无 WebGL 浏览器同样干净通透 */}
      <div
        aria-hidden
        style={{ borderRadius: `${radius}px` }}
        className={cn(
          "liquid-glass-surface pointer-events-none absolute inset-0 border border-[rgba(255,255,255,0.26)] bg-[linear-gradient(180deg,rgba(255,255,255,0.17)_0%,rgba(255,255,255,0.08)_100%)] shadow-[0_20px_48px_rgba(0,0,0,0.44),inset_0_1px_0_rgba(255,255,255,0.26)] backdrop-blur-md transition-opacity duration-(--dur-base) ease-out",
          glReady ? "opacity-0" : "opacity-100",
        )}
      />

      {/* WebGL1 真实液态玻璃画布（四周预留 24px 阴影缓冲，不阻挡交互） */}
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{
          inset: `-${SHADOW_PAD}px`,
          width: `calc(100% + ${SHADOW_PAD * 2}px)`,
          height: `calc(100% + ${SHADOW_PAD * 2}px)`,
        }}
        className={cn(
          "pointer-events-none absolute z-0 transition-opacity duration-(--dur-base) ease-out",
          glReady ? "opacity-100" : "opacity-0",
        )}
      />

      {/* 前景内容层 */}
      <div className={cn("relative z-1", innerClassName)}>{children}</div>
    </div>
  );
}
