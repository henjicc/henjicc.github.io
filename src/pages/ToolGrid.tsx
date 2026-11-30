import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { isToy } from "~/shell/env";
import { prefersReducedMotion } from "~/shell/media";
import { toolPath } from "~/tools/lookup";
import { tools } from "~/tools/registry";
import { cn } from "~/ui/lib/utils";
import { ToolCard } from "~/ui/tool-card";
import { sceneUrl } from "./scene";

/** 水印工具微场景：无框暗房画布与真实工具舞台呼应，悬停时四角取景标顺滑收束、水印标平滑滑向画面中心。 */
function WatermarkStage() {
  return (
    <div className="relative z-1 aspect-16/10 w-[82%] overflow-hidden rounded-sm bg-ground shadow-[0_14px_34px_rgba(0,0,0,0.55)] ring-1 ring-line-strong">
      <img
        src={sceneUrl}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover object-[center_34%] transition-[scale] duration-(--dur-scene) ease-out group-hover:scale-[1.05]"
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[rgba(9,9,9,0.12)] to-[rgba(9,9,9,0.58)]" />
      <span
        aria-hidden
        className="pointer-events-none absolute top-2.5 left-2.5 size-2.5 border-t border-l border-[rgba(255,255,255,0.34)] transition-[translate,border-color] duration-(--dur-gentle) ease-out group-hover:translate-x-1 group-hover:translate-y-1 group-hover:border-on-scene/85"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-2.5 right-2.5 size-2.5 border-t border-r border-[rgba(255,255,255,0.34)] transition-[translate,border-color] duration-(--dur-gentle) ease-out group-hover:-translate-x-1 group-hover:translate-y-1 group-hover:border-on-scene/85"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-2.5 left-2.5 size-2.5 border-b border-l border-[rgba(255,255,255,0.34)] transition-[translate,border-color] duration-(--dur-gentle) ease-out group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:border-on-scene/85"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-2.5 bottom-2.5 size-2.5 border-r border-b border-[rgba(255,255,255,0.34)] transition-[translate,border-color] duration-(--dur-gentle) ease-out group-hover:-translate-x-1 group-hover:-translate-y-1 group-hover:border-on-scene/85"
      />
      <span className="absolute right-3.5 bottom-3 text-[12px] font-bold tracking-[0.06em] text-on-scene/88 [text-shadow:0_2px_10px_rgba(0,0,0,0.65)] transition-[translate,opacity] duration-(--dur-gentle) ease-out group-hover:-translate-x-[52%] group-hover:-translate-y-[96%] group-hover:opacity-100">
        痕继痕迹
      </span>
    </div>
  );
}

/** 随机抽取微场景：与新版工具舞台完全一致——无横线特粗居中大字，悬停时原地利落切换人名并散开香槟金/铂银礼花微片。 */
function RandomPickerStage() {
  const chips = [
    "left-[18%] top-[24%] h-1.5 w-3.5 rotate-[-24deg] bg-[#f3cf7a] group-hover:-translate-x-2.5 group-hover:-translate-y-2 group-hover:rotate-[-42deg] group-hover:opacity-95",
    "right-[19%] top-[26%] h-1.5 w-3 rotate-[28deg] bg-[#f4f4f5] group-hover:translate-x-2.5 group-hover:-translate-y-2.5 group-hover:rotate-[48deg] group-hover:opacity-90",
    "left-[24%] bottom-[25%] h-1.5 w-2.5 rotate-[18deg] bg-[#38bdf8] group-hover:-translate-x-3 group-hover:translate-y-1.5 group-hover:rotate-[36deg] group-hover:opacity-85",
    "right-[22%] bottom-[24%] h-1.5 w-3.5 rotate-[-22deg] bg-[#fde68a] group-hover:translate-x-3 group-hover:translate-y-2 group-hover:rotate-[-46deg] group-hover:opacity-95",
    "left-[36%] top-[18%] size-1.5 rotate-45 bg-[#fda4af] group-hover:-translate-x-1.5 group-hover:-translate-y-2.5 group-hover:opacity-85",
    "right-[35%] bottom-[19%] size-1.5 rotate-45 bg-[#f4f4f5] group-hover:translate-x-1.5 group-hover:translate-y-2 group-hover:opacity-80",
  ];
  return (
    <div className="relative z-1 grid h-[76%] w-[86%] place-items-center overflow-hidden">
      {/* 礼花箔片微点缀：常态极淡隐匿，悬停时从中心轻盈绽放 */}
      {chips.map((cls, i) => (
        <i
          key={i}
          aria-hidden
          className={cn(
            "pointer-events-none absolute rounded-[1px] opacity-25 transition-[translate,rotate,opacity] duration-(--dur-gentle) ease-out",
            cls,
          )}
        />
      ))}
      <div className="relative grid place-items-center">
        <span
          style={{ WebkitTextStroke: "0.02em currentColor", paintOrder: "stroke fill" }}
          className="col-start-1 row-start-1 text-[26px] font-black tracking-[0.06em] text-ink transition-[opacity,scale] duration-(--dur-base) ease-out group-hover:scale-90 group-hover:opacity-0"
        >
          陈声
        </span>
        <span
          style={{ WebkitTextStroke: "0.02em currentColor", paintOrder: "stroke fill" }}
          className="col-start-1 row-start-1 scale-110 text-[26px] font-black tracking-[0.06em] text-ink opacity-0 transition-[opacity,scale] duration-(--dur-base) ease-out group-hover:scale-100 group-hover:opacity-100"
        >
          周起
        </span>
      </div>
    </div>
  );
}

/** 批量文本处理微场景：与真实工具一致的 1px 细线双栏对照行，悬停时右侧结果顺滑铺展并点亮状态点。 */
function BatchTextStage() {
  const rows = [
    { src: "w-[88%]", delay: "" },
    { src: "w-[64%]", delay: "delay-75" },
    { src: "w-[78%]", delay: "delay-150" },
  ];
  return (
    <div className="relative z-1 flex h-[74%] w-[84%] flex-col justify-center divide-y divide-line">
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_16px_1fr_8px] items-center gap-2 py-2.5">
          <i className={cn("block h-1.5 rounded-full bg-ink/20", row.src)} />
          <span
            aria-hidden
            className="text-center text-[11px] text-ink-faint transition-[translate,color] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:text-ink-muted"
          >
            →
          </span>
          <i
            className={cn(
              "block h-1.5 w-full origin-left scale-x-[0.62] rounded-full bg-ink opacity-40 transition-[scale,opacity] duration-(--dur-gentle) ease-out group-hover:scale-x-100 group-hover:opacity-95",
              row.delay,
            )}
          />
          <i
            className={cn(
              "block size-1.5 rounded-full bg-ink/25 transition-[background-color,box-shadow] duration-(--dur-gentle) ease-out group-hover:bg-ink group-hover:shadow-[0_0_8px_rgba(255,255,255,0.65)]",
              row.delay,
            )}
          />
        </div>
      ))}
    </div>
  );
}

const toolStages: Record<string, () => ReactNode> = {
  watermark: () => <WatermarkStage />,
  "random-picker": () => <RandomPickerStage />,
  "batch-text": () => <BatchTextStage />,
};

/**
 * 动态工具网格：3 个工具时桌面 3 列，未来扩展到 4 个工具时自动切 2×2 / 超宽 4 列对称排版，TOY 保持 2 列。
 * scrollReveal 开启时（首页第二屏），卡片滚入视口再交错浮现。
 */
export function ToolGrid({ scrollReveal = false, className }: { scrollReveal?: boolean; className?: string }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const [revealState, setRevealState] = useState<"hidden" | "visible" | undefined>(undefined);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // 网格级近场玻璃边光：一帧内批量读取并更新所有工具卡的相对坐标，光标滑过某张卡边缘时相邻卡片的 1px 玻璃倒角也会柔和泛光。
  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    const grid = gridRef.current;
    if (!grid) return;
    const { clientX, clientY } = e;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const cards = grid.querySelectorAll<HTMLElement>("[data-glass-card]");
      const coords = Array.from(cards, (card) => {
        const rect = card.getBoundingClientRect();
        return { card, x: clientX - rect.left, y: clientY - rect.top };
      });
      for (const { card, x, y } of coords) {
        card.style.setProperty("--mx", `${x}px`);
        card.style.setProperty("--my", `${y}px`);
        card.style.setProperty("--rim", "0.85");
      }
    });
  }

  function handlePointerLeave() {
    const grid = gridRef.current;
    if (!grid) return;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    for (const card of grid.querySelectorAll<HTMLElement>("[data-glass-card]")) {
      card.style.setProperty("--rim", "0");
    }
  }

  useEffect(() => {
    if (!scrollReveal || prefersReducedMotion()) return;
    const el = gridRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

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

  const desktopCols = !isToy ? (tools.length === 4 ? "xl:grid-cols-4" : "lg:grid-cols-3") : undefined;

  return (
    <div
      ref={gridRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn("grid grid-cols-1 gap-5 sm:grid-cols-2 md:gap-6 min-[120rem]:gap-8", desktopCols, className)}
    >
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
