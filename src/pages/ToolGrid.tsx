import { useEffect, useRef, useState, type ReactNode } from "react";
import { isToy } from "~/shell/env";
import { prefersReducedMotion } from "~/shell/media";
import { toolPath } from "~/tools/lookup";
import { tools } from "~/tools/registry";
import { cn } from "~/ui/lib/utils";
import { ToolCard } from "~/ui/tool-card";
import { sceneUrl } from "./scene";

/** 水印工具微场景：纯中性暗房取景框 + 九宫格锚点，悬停时画面轻推、四角取景线向内收束、“痕继”印记滑到中心。 */
function WatermarkStage() {
  return (
    <div className="relative z-1 aspect-16/10 w-[82%] overflow-hidden rounded-sm border border-line-strong bg-ground shadow-[0_12px_30px_rgba(0,0,0,0.5)]">
      <img
        src={sceneUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover object-[center_34%] transition-transform duration-(--dur-scene) ease-out group-hover:scale-[1.05]"
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[rgba(9,9,9,0.14)] to-[rgba(9,9,9,0.6)]" />
      {/* 四角取景线：悬停时向内收束并点亮 */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-2 left-2 size-2.5 rounded-tl-[3px] border-t border-l border-[rgba(255,255,255,0.34)] transition-[inset,border-color] duration-(--dur-base) ease-out group-hover:top-3 group-hover:left-3 group-hover:border-ink"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-2 right-2 size-2.5 rounded-tr-[3px] border-t border-r border-[rgba(255,255,255,0.34)] transition-[inset,border-color] duration-(--dur-base) ease-out group-hover:top-3 group-hover:right-3 group-hover:border-ink"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-2 left-2 size-2.5 rounded-bl-[3px] border-b border-l border-[rgba(255,255,255,0.34)] transition-[inset,border-color] duration-(--dur-base) ease-out group-hover:bottom-3 group-hover:left-3 group-hover:border-ink"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-2 bottom-2 size-2.5 rounded-br-[3px] border-r border-b border-[rgba(255,255,255,0.34)] transition-[inset,border-color] duration-(--dur-base) ease-out group-hover:right-3 group-hover:bottom-3 group-hover:border-ink"
      />
      {/* 九宫格锚点 */}
      <div aria-hidden className="absolute inset-3 grid grid-cols-3 grid-rows-3 place-items-center">
        {Array.from({ length: 9 }, (_, i) => (
          <i
            key={i}
            className={cn(
              "block size-1 rounded-full bg-[rgba(255,255,255,0.3)] transition-[transform,background-color] duration-(--dur-base) ease-out",
              i === 4 && "group-hover:scale-150 group-hover:bg-ink",
            )}
          />
        ))}
      </div>
      {/* 悬浮玻璃水印标：悬停从右下角轻盈滑向画面中心 */}
      <span className="absolute right-3 bottom-2.5 rounded-[5px] border border-[rgba(255,255,255,0.24)] bg-[rgba(10,10,10,0.64)] px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] text-on-scene backdrop-blur-sm transition-[transform,border-color] duration-(--dur-gentle) ease-out group-hover:-translate-x-[58%] group-hover:-translate-y-[96%] group-hover:border-on-scene/70">
        痕继
      </span>
    </div>
  );
}

/** 随机抽取微场景：5 项同心景深滚轮，纯黑白灰玻璃锁定框，悬停平滑滚动并高亮下一项。 */
function RandomPickerStage() {
  return (
    <div className="relative z-1 flex h-[78%] w-[82%] flex-col items-center justify-center overflow-hidden rounded-sm border border-line bg-ground/95">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-1 h-7 bg-gradient-to-b from-ground to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-1 h-7 bg-gradient-to-t from-ground to-transparent" />
      {/* 居中锁定框：与每一行 28px 高严格同心 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-3 h-7.5 rounded-sm border border-line-strong bg-[rgba(255,255,255,0.04)] transition-[border-color,background-color] duration-(--dur-base) ease-out group-hover:border-ink/45 group-hover:bg-[rgba(255,255,255,0.08)]"
      />
      <div className="flex flex-col items-center transition-transform duration-(--dur-scene) ease-out group-hover:-translate-y-7">
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">顾安</span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">林屿</span>
        <span className="flex h-7 items-center text-[15px] font-semibold text-ink transition-[color,font-size] duration-(--dur-base) group-hover:text-[12.5px] group-hover:font-normal group-hover:text-ink-faint">
          陈声
        </span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint transition-[color,font-size] duration-(--dur-base) group-hover:text-[15px] group-hover:font-semibold group-hover:text-ink">
          周起
        </span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">沈溪</span>
      </div>
    </div>
  );
}

/** 批量文本处理微场景：双层纯黑白灰文稿卡片，悬停时右侧梳理出整齐段落并掠过一道银白微光。 */
function BatchTextStage() {
  return (
    <div className="relative z-1 grid h-[76%] w-[84%] grid-cols-[1fr_20px_1fr] items-center gap-2">
      <div className="flex h-full flex-col justify-center gap-2 rounded-sm border border-line bg-ground/95 p-3 transition-opacity duration-(--dur-base) group-hover:opacity-65">
        <i className="block h-1.25 w-[92%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[64%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[82%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[46%] rounded-full bg-line-strong" />
      </div>
      <span
        aria-hidden
        className="justify-self-center text-[13px] text-ink-faint transition-[color,transform] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:text-ink"
      >
        →
      </span>
      <div className="relative flex h-full flex-col justify-center gap-2 overflow-hidden rounded-sm border border-line bg-ground/95 p-3 transition-colors duration-(--dur-base) group-hover:border-line-strong">
        <i className="block h-1.25 w-[72%] rounded-full bg-ink/45 transition-[width,background-color] duration-(--dur-gentle) ease-out group-hover:w-[88%] group-hover:bg-ink/90" />
        <i className="block h-1.25 w-[72%] rounded-full bg-ink/45 transition-[width,background-color] delay-75 duration-(--dur-gentle) ease-out group-hover:w-[88%] group-hover:bg-ink/90" />
        <i className="block h-1.25 w-[50%] rounded-full bg-ink/45 transition-[width,background-color] delay-150 duration-(--dur-gentle) ease-out group-hover:w-[66%] group-hover:bg-ink/90" />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -translate-x-full bg-gradient-to-r from-transparent via-[rgba(255,255,255,0.18)] to-transparent opacity-0 group-hover:animate-[scan-sweep_900ms_var(--ease-out)_both]"
        />
      </div>
    </div>
  );
}

const toolStages: Record<string, () => ReactNode> = {
  watermark: () => <WatermarkStage />,
  "random-picker": () => <RandomPickerStage />,
  "batch-text": () => <BatchTextStage />,
};

/**
 * 情绪网格工具展区：桌面 3 列自适应（TOY 两个工具时 2 列）。
 * 当 scrollReveal 开启时（首页第二屏），卡片在滚入视口那一刻才真正依次交错浮现，不会在首屏阶段就提前播完。
 */
export function ToolGrid({ scrollReveal = false, className }: { scrollReveal?: boolean; className?: string }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [revealState, setRevealState] = useState<"hidden" | "visible" | undefined>(undefined);

  useEffect(() => {
    if (!scrollReveal || prefersReducedMotion()) return;
    const el = gridRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    // 已经进视口（如直接跳到 #tools 或首屏下方可见）时直接播放一轮轻浮现，否则先蓄势等滚到再出场
    const rect = el.getBoundingClientRect();
    const alreadyVisible = rect.top < window.innerHeight * 0.92;
    if (alreadyVisible) {
      setRevealState("hidden");
      const id = requestAnimationFrame(() => setRevealState("visible"));
      return () => cancelAnimationFrame(id);
    }

    setRevealState("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRevealState("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollReveal]);

  return (
    <div ref={gridRef} className={cn("grid grid-cols-1 gap-5 sm:grid-cols-2 md:gap-6 min-[120rem]:gap-8", !isToy && "lg:grid-cols-3", className)}>
      {tools.map((t, idx) => (
        <ToolCard
          key={t.id}
          id={t.id}
          name={t.name}
          summary={t.summary}
          icon={t.icon}
          status={t.status}
          to={t.status === "live" ? (isToy ? `/tools/${t.id}` : toolPath(t.id)) : undefined}
          stage={toolStages[t.id]?.()}
          meta={t.local === false ? "自备模型接口" : "浏览器本地"}
          revealState={revealState}
          className={!scrollReveal ? "animate-mist-in" : undefined}
          style={
            revealState
              ? { transitionDelay: revealState === "visible" ? `${idx * 95}ms` : "0ms" }
              : { animationDelay: `${Math.min(idx * 65, 240)}ms` }
          }
        />
      ))}
    </div>
  );
}
