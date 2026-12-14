import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "~/ui/lib/utils";

/**
 * 生成苹果风格连续曲率圆角矩形（Continuous Corner / Squircle）SVG 路径。
 * 相比普通 CSS 圆角在直边与圆弧衔接处发生曲率突变，这里用双段对称三次贝塞尔从 1.44r 处平缓起弯，
 * 在 45° 对角点保持 C² 对称连续，在所有浏览器下都呈现与 macOS / iOS 一致的顺滑圆角。
 */
function buildContinuousRectPath(w: number, h: number, radius: number, inset = 0): string {
  const x0 = inset;
  const y0 = inset;
  const width = Math.max(0, w - inset * 2);
  const height = Math.max(0, h - inset * 2);
  const x1 = x0 + width;
  const y1 = y0 + height;

  const r = Math.min(Math.max(0, radius - inset), width / 2.88, height / 2.88);
  const a = 1.44 * r;
  const b = 0.86 * r;
  const c1 = 0.488 * r;
  const c2 = 0.028 * r;
  const m = 0.258 * r;

  const f = (n: number) => n.toFixed(2);
  return [
    `M ${f(x0 + a)} ${f(y0)}`,
    `L ${f(x1 - a)} ${f(y0)}`,
    `C ${f(x1 - b)} ${f(y0)} ${f(x1 - c1)} ${f(y0 + c2)} ${f(x1 - m)} ${f(y0 + m)}`,
    `C ${f(x1 - c2)} ${f(y0 + c1)} ${f(x1)} ${f(y0 + b)} ${f(x1)} ${f(y0 + a)}`,
    `L ${f(x1)} ${f(y1 - a)}`,
    `C ${f(x1)} ${f(y1 - b)} ${f(x1 - c2)} ${f(y1 - c1)} ${f(x1 - m)} ${f(y1 - m)}`,
    `C ${f(x1 - c1)} ${f(y1 - c2)} ${f(x1 - b)} ${f(y1)} ${f(x1 - a)} ${f(y1)}`,
    `L ${f(x0 + a)} ${f(y1)}`,
    `C ${f(x0 + b)} ${f(y1)} ${f(x0 + c1)} ${f(y1 - c2)} ${f(x0 + m)} ${f(y1 - m)}`,
    `C ${f(x0 + c2)} ${f(y1 - c1)} ${f(x0)} ${f(y1 - b)} ${f(x0)} ${f(y1 - a)}`,
    `L ${f(x0)} ${f(y0 + a)}`,
    `C ${f(x0)} ${f(y0 + b)} ${f(x0 + c2)} ${f(y0 + c1)} ${f(x0 + m)} ${f(y0 + m)}`,
    `C ${f(x0 + c1)} ${f(y0 + c2)} ${f(x0 + b)} ${f(y0)} ${f(x0 + a)} ${f(y0)}`,
    "Z",
  ].join(" ");
}

type LiquidGlassProps = {
  children: ReactNode;
  radius?: number;
  className?: string;
  innerClassName?: string;
};

/**
 * 苹果 Liquid Glass 纯白通透液态玻璃容器：
 * - 苹果连续曲率超椭圆轮廓（Squircle）裁切 + 1px 连续曲率纯白镜面描边
 * - Chromium 下按需异步叠加 Snell 凸倒角光学折射（blur 先于 displacement，零暗角）
 * - 其余浏览器无缝回退为纯净高饱和白玻璃毛玻璃质感
 */
export function LiquidGlass({ children, radius = 24, className, innerClassName }: LiquidGlassProps) {
  const uid = useId().replace(/:/g, "");
  const filterId = `lg-refract-${uid}`;
  const rimGradId = `lg-rim-${uid}`;
  const hostRef = useRef<HTMLDivElement>(null);
  const [geom, setGeom] = useState<{ w: number; h: number; mapUrl: string | null } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let alive = true;
    let raf = 0;
    let refractFn: ((w: number, h: number, r: number) => string | null) | null = null;
    const isChromium = typeof window !== "undefined" && "chrome" in window;

    const measure = () => {
      raf = 0;
      if (!alive) return;
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w <= 0 || h <= 0) return;
      const mapUrl = refractFn ? refractFn(w, h, radius) : null;
      setGeom((prev) => (prev && prev.w === w && prev.h === h && prev.mapUrl === mapUrl ? prev : { w, h, mapUrl }));
    };

    raf = requestAnimationFrame(measure);
    if (isChromium) {
      void import("./liquid-glass-refract").then((mod) => {
        if (!alive) return;
        refractFn = mod.buildRefractionMap;
        if (!raf) raf = requestAnimationFrame(measure);
      });
    }

    const ro = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      alive = false;
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [radius]);

  const clipPath = geom ? buildContinuousRectPath(geom.w, geom.h, radius, 0) : null;
  const strokePath = geom ? buildContinuousRectPath(geom.w, geom.h, radius, 0.5) : null;

  const surfaceStyle: CSSProperties = {
    borderRadius: `${radius}px`,
    ...(clipPath ? { clipPath: `path('${clipPath}')` } : {}),
  };

  const backdropStyle: CSSProperties = {
    backdropFilter: geom?.mapUrl ? `blur(18px) saturate(1.85) url(#${filterId})` : "blur(20px) saturate(1.85)",
    WebkitBackdropFilter: "blur(20px) saturate(1.85)",
  };

  return (
    <div ref={hostRef} className={cn("relative [filter:drop-shadow(0_18px_42px_rgba(0,0,0,0.44))]", className)}>
      {geom?.mapUrl ? (
        <svg aria-hidden className="pointer-events-none absolute size-0 overflow-hidden" width="0" height="0">
          <defs>
            <filter id={filterId} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={geom.mapUrl} x="0" y="0" width={geom.w} height={geom.h} preserveAspectRatio="none" result="lg-map" />
              <feDisplacementMap in="SourceGraphic" in2="lg-map" scale="12" xChannelSelector="R" yChannelSelector="G" />
            </filter>
          </defs>
        </svg>
      ) : null}

      <div
        style={surfaceStyle}
        className={cn(
          "liquid-glass-surface relative overflow-hidden transition-[background-color] duration-(--dur-base) ease-out",
          innerClassName,
        )}
      >
        <div
          aria-hidden
          style={backdropStyle}
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.16)_0%,rgba(255,255,255,0.08)_100%)] transition-[background] duration-(--dur-base) ease-out group-hover/glass:bg-[linear-gradient(180deg,rgba(255,255,255,0.21)_0%,rgba(255,255,255,0.11)_100%)]"
        />
        <div className="relative z-1">{children}</div>
      </div>

      {geom && strokePath ? (
        <svg aria-hidden viewBox={`0 0 ${geom.w} ${geom.h}`} className="pointer-events-none absolute inset-0 z-2 size-full overflow-visible">
          <defs>
            <linearGradient id={rimGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.48)" />
              <stop offset="36%" stopColor="rgba(255,255,255,0.16)" />
              <stop offset="72%" stopColor="rgba(255,255,255,0.12)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0.32)" />
            </linearGradient>
          </defs>
          <path d={strokePath} fill="none" stroke={`url(#${rimGradId})`} strokeWidth="1" />
        </svg>
      ) : (
        <div
          aria-hidden
          style={{ borderRadius: `${radius}px` }}
          className="liquid-glass-fallback-rim pointer-events-none absolute inset-0 z-2 border border-[rgba(255,255,255,0.25)]"
        />
      )}
    </div>
  );
}
