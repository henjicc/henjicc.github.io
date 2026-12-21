import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { henjiAiPs, sayIt } from "~/content/site";
import { isToy } from "~/shell/env";
import { prefersReducedMotion } from "~/shell/media";
import { toolPath } from "~/tools/lookup";
import { tools } from "~/tools/registry";
import { HenjiAiPsIcon } from "~/ui/henji-ai-ps-icon";
import { cn } from "~/ui/lib/utils";
import { SayItIcon } from "~/ui/sayit-icon";
import { ToolCard } from "~/ui/tool-card";
import { sceneUrl, sceneWebpUrl } from "./scene";

const SAYIT_WAVE = [10, 18, 26, 15, 22, 12, 17] as const;

/** 说吧! 微场景：官方连续曲率应用图标居中呈示，悬停时轻微浮起并触发声波律动与成文落定。 */
function SayItStage() {
  return (
    <div className="relative z-1 flex h-[84%] w-[88%] flex-col items-center justify-center gap-3 select-none">
      <div className="relative grid place-items-center">
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(58,128,248,0.22)_0%,transparent_70%)] opacity-60 transition-opacity duration-(--dur-gentle) ease-out group-hover:opacity-100"
        />
        <SayItIcon
          size={64}
          className="relative size-15 [filter:drop-shadow(0_10px_24px_rgba(31,92,224,0.34))] transition-transform duration-(--dur-base) ease-out group-hover:-translate-y-0.5 group-hover:scale-[1.06] sm:size-16"
        />
      </div>
      <div className="flex items-center gap-2.5 rounded-full border border-line/90 bg-[#0b0b0b]/90 px-3 py-1.5 text-[11px] text-ink-muted">
        <span aria-hidden className="flex h-4 items-center gap-[3px]">
          {SAYIT_WAVE.map((h, i) => (
            <i
              key={i}
              style={{ "--h": `${h}px`, animationDelay: `${i * 70}ms` } as CSSProperties}
              className="card-sayit-bar block w-[2px] rounded-full bg-[#3A80F8]/80"
            />
          ))}
        </span>
        <span className="font-medium tracking-[0.02em] text-ink/88">说了，就写好了</span>
      </div>
    </div>
  );
}

const PS_TOOLS = [0, 1, 2, 3] as const;
const PS_LAYERS = [0, 1, 2] as const;

/** 痕迹 AI（PS 版）微场景：暗灰 Photoshop 工作区中呈示选区虚线框、品牌标识与右侧图层叠层；悬停时选区泛起流光并点亮顶部 AI 图层。 */
function HenjiAiPsStage() {
  return (
    <div className="card-ps-stage select-none">
      <div className="card-ps-bar">
        <div className="flex items-center gap-1.5">
          <span className="card-ps-badge">Ps</span>
          <span className="h-1 w-9 rounded-full bg-white/14" />
        </div>
        <span aria-hidden className="size-1.5 rounded-full bg-[#09A8F7]/75" />
      </div>

      <div className="flex min-h-0 flex-1">
        <div aria-hidden className="card-ps-rail">
          {PS_TOOLS.map((n) => (
            <span key={n} data-active={n === 1 || undefined} />
          ))}
        </div>

        <div className="stage-dots card-ps-canvas">
          <div className="card-ps-marquee">
            <span aria-hidden className="card-ps-sheen" />
            <HenjiAiPsIcon size={34} className="card-ps-mark" />
          </div>
        </div>

        <div aria-hidden className="card-ps-layers">
          {PS_LAYERS.map((n) => (
            <div key={n} data-ai={n === 0 || undefined}>
              <i />
              <span />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const WM_FOUR = [1, 2, 3, 4] as const;
const WM_TILES = Array.from({ length: 25 }, (_, i) => i);

/** 加个水印微场景：默认静置右下角；悬停时浮现选中框将水印拖至居中并斜转，随即以中心为原点一下铺满全屏平铺水印，并微调不透明度落定（约 1.85s）。 */
function WatermarkStage() {
  return (
    <div className="card-wm-stage relative z-1 aspect-16/10 w-[82%] overflow-hidden rounded-sm bg-ground shadow-[0_14px_34px_rgba(0,0,0,0.55)] ring-1 ring-line-strong">
      <picture className="block h-full w-full">
        <source srcSet={sceneWebpUrl} type="image/webp" />
        <img
          src={sceneUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-[center_34%] transition-[scale] duration-(--dur-scene) ease-out group-hover:scale-[1.04]"
        />
      </picture>
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[rgba(9,9,9,0.12)] to-[rgba(9,9,9,0.58)]" />
      <div aria-hidden className="card-wm-tile">
        {WM_TILES.map((n) => (
          <span key={n}>痕继痕迹</span>
        ))}
      </div>
      {WM_FOUR.map((n) => (
        <span key={n} aria-hidden className={`card-wm-c card-wm-c${n}`} />
      ))}
      <span className="card-wm-drag">
        <span aria-hidden className="card-wm-box">
          {WM_FOUR.map((n) => (
            <i key={n} />
          ))}
        </span>
        痕继痕迹
      </span>
    </div>
  );
}

const RP_COLORS = ["#ffd644", "#ff5770", "#1fd1ff", "#c270ff", "#38f0b8", "#fff9eb", "#ff9429"] as const;

// [角度deg, 延迟0.01s, 色索引]
const RP_STREAKS: readonly [number, number, number][] = [
  [-158, 2, 0],
  [-126, 8, 5],
  [-42, 4, 2],
  [-14, 11, 5],
  [24, 6, 0],
  [146, 9, 2],
];

// [tx, ty, rot, 色索引, 前景层1]
const RP_CONFETTI: readonly [number, number, number, number, 1?][] = [
  [-74, -34, -48, 0],
  [72, -38, 52, 1],
  [-62, 26, 38, 2],
  [66, 22, -44, 3],
  [-32, -46, 64, 4],
  [36, -44, -56, 5],
  [-86, -6, -32, 6],
  [84, -4, 40, 4],
  [-18, 36, -62, 1],
  [22, 34, 48, 0],
  [-44, -14, -36, 0, 1],
  [42, -18, 42, 2, 1],
  [14, 14, -28, 1, 1],
];

const RP_WORDS = ["准备好了", "林小雾", "陈天光", "许晨", "白鹿", "沈一舟", "夏至", "周起"] as const;

/** 随机抽取微场景：默认静置；悬停时复刻真实抽取——快速加速切名 + 径向流光 + 微震，随后「砰！」定格中签并炸开前后景礼花（约 1.45s）。 */
function RandomPickerStage() {
  return (
    <div className="card-rp-stage relative z-1 grid h-[82%] w-[88%] place-items-center overflow-hidden">
      {RP_STREAKS.map(([ang, d, ci], i) => (
        <i
          key={i}
          aria-hidden
          style={{ "--ang": `${ang}deg`, background: `linear-gradient(90deg,transparent,${RP_COLORS[ci]})`, animationDelay: `${d * 0.01}s` } as CSSProperties}
          className="card-rp-streak"
        />
      ))}
      <div className="relative z-10 grid place-items-center select-none">
        {RP_WORDS.map((word, i) => (
          <span
            key={word}
            aria-hidden={i > 0 || undefined}
            className={cn(
              "card-rp-word",
              i === 0 ? "card-rp-idle" : i === RP_WORDS.length - 1 ? "card-rp-winner opacity-0" : `card-rp-roll-${i} opacity-0`,
            )}
          >
            {word}
          </span>
        ))}
      </div>
      {RP_CONFETTI.map(([tx, ty, rot, ci, front], i) => (
        <i
          key={i}
          aria-hidden
          style={{ "--tx": `${tx}px`, "--ty": `${ty}px`, "--rot": `${rot}deg`, background: RP_COLORS[ci] } as CSSProperties}
          className={cn("card-rp-confetti", front ? "z-20 h-2 w-3.5" : "z-0 h-1.5 w-3")}
        />
      ))}
    </div>
  );
}

/** 批量文本处理微场景：默认静置 3 行原始文本；悬停时扫过一道规则光束，真实呈现时间轴/注释红删与中英排版绿增 Diff（约 1.35s）。 */
function BatchTextStage() {
  return (
    <div className="relative z-1 flex h-[78%] w-[86%] flex-col justify-center overflow-hidden rounded-sm border border-line/80 bg-[#0b0b0b]/90 px-3.5 py-2.5 text-[11px] leading-[1.7] select-none">
      <span aria-hidden className="card-bt-beam" />

      <div className="grid divide-y divide-line/60">
        {/* 第 1 行：字幕时间轴被红删 */}
        <div className="flex items-center gap-2 py-1.5">
          <span className="w-3 font-num text-[10px] text-ink-faint">1</span>
          <span className="card-bt-strike truncate rounded-[3px] px-1 font-mono text-[10.5px] text-ink-muted line-through decoration-transparent">
            00:01,200 --&gt; 00:04,500
          </span>
        </div>

        {/* 第 2 行：AI工具2026[笑声] → 实时清洗为 AI 工具 2026 */}
        <div className="flex items-center gap-2 py-1.5">
          <span className="w-3 font-num text-[10px] text-ink-faint">2</span>
          <span className="relative grid min-w-0 flex-1 items-center">
            <span className="card-bt-old-hide col-start-1 row-start-1 truncate text-ink-muted">
              AI工具2026<span className="card-bt-strike rounded-[3px] px-0.5 line-through decoration-transparent">[笑声]</span>
            </span>
            <span className="card-bt-add col-start-1 row-start-1 truncate text-ink opacity-0">
              AI <span className="rounded-[3px] bg-[#34d399]/16 px-1 text-[#34d399]">工具</span> 2026
            </span>
          </span>
        </div>

        {/* 第 3 行：保留正文 + 右侧实时完成变更提示 */}
        <div className="flex items-center justify-between gap-2 py-1.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="w-3 font-num text-[10px] text-ink-faint">3</span>
            <span className="truncate text-ink/85">浏览器本地即时清洗</span>
          </span>
          <span className="card-bt-badge flex-none font-num text-[10px] font-bold text-[#34d399] opacity-0">✓ 2 处变更</span>
        </div>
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
 * 动态工具网格：4 个工具时超宽 4 列对称排版，其余桌面 3 列舒展排版，TOY 保持 2 列。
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

  const showExternal = !isToy;
  const externalCount = showExternal ? 2 : 0;
  const totalCount = externalCount + tools.length;
  const desktopCols = !isToy ? (totalCount === 4 ? "xl:grid-cols-4" : "lg:grid-cols-3") : undefined;

  const delayStyle = (order: number): CSSProperties =>
    revealState
      ? { transitionDelay: revealState === "visible" ? `${order * 95}ms` : "0ms" }
      : { animationDelay: `${Math.min(order * 65, 240)}ms` };

  return (
    <div
      ref={gridRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn("grid grid-cols-1 gap-5 sm:grid-cols-2 md:gap-6 min-[120rem]:gap-8", desktopCols, className)}
    >
      {showExternal ? (
        <>
          <ToolCard
            id={sayIt.id}
            name={sayIt.name}
            summary={sayIt.summary}
            href={sayIt.href}
            stage={<SayItStage />}
            revealState={revealState}
            className={!scrollReveal ? "animate-mist-in" : undefined}
            style={delayStyle(0)}
          />
          <ToolCard
            id={henjiAiPs.id}
            name={henjiAiPs.name}
            summary={henjiAiPs.summary}
            href={henjiAiPs.href}
            stage={<HenjiAiPsStage />}
            revealState={revealState}
            className={!scrollReveal ? "animate-mist-in" : undefined}
            style={delayStyle(1)}
          />
        </>
      ) : null}
      {tools.map((t, idx) => {
        const order = idx + externalCount;
        return (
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
            style={delayStyle(order)}
          />
        );
      })}
    </div>
  );
}
