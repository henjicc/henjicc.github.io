import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { VideosFile } from "~/content/schema";
import { communityGroups, featuredProducts, showVideos, site } from "~/content/site";
import { formatDate } from "~/content/videos";
import { ExternalLink } from "~/shell/links";
import { prefersReducedMotion } from "~/shell/media";
import { cn } from "~/ui/lib/utils";
import { MistPanel } from "~/ui/mist-panel";
import { SocialIcon } from "~/ui/social-icon";
import { Wordmark } from "~/ui/wordmark";
import { HeroCommunity } from "./HeroCommunity";
import { HeroProducts } from "./HeroProducts";
import { sceneUrl, sceneWebpUrl } from "./scene";
import { ToolGrid } from "./ToolGrid";
import { VideoItem } from "./VideoItem";

/**
 * 首屏背景照片：
 * - 外层铺 188B 内联极轻占位底图（.hero-backdrop-lqip），0ms 首帧即见山林与灰雾轮廓、不黑屏；
 * - 主图采用 WebP + JPEG 兜底直出（不设 opacity-0 门禁、不等 React 水合与 950ms 淡入），配合路由 preload 与 decoding="sync"，
 *   本地与缓存命中时与文字同帧呈现。
 */
function HeroBackdrop() {
  return (
    <div aria-hidden className="hero-backdrop-lqip pointer-events-none absolute inset-0 -z-2 overflow-hidden">
      <picture className="block h-full w-full">
        <source srcSet={sceneWebpUrl} type="image/webp" />
        <img
          src={sceneUrl}
          alt=""
          fetchPriority="high"
          decoding="sync"
          className="h-full w-full object-cover object-[center_28%]"
        />
      </picture>
    </div>
  );
}

export function HomePage({ data }: { data: VideosFile }) {
  const [latest, ...recent] = data.videos;
  const feature = showVideos && latest;

  const toolsHeadRef = useRef<HTMLDivElement>(null);
  const [cueHidden, setCueHidden] = useState(false);
  const [toolsHeadReveal, setToolsHeadReveal] = useState<"hidden" | "visible" | undefined>(undefined);

  // 仅在越过 40px 阈值时更新向下箭头状态，滚动期间零 DOM 写操作，4K 保持满帧丝滑。
  useEffect(() => {
    const sync = () => setCueHidden(window.scrollY > 40);
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    return () => window.removeEventListener("scroll", sync);
  }, []);

  // 第二屏标题随滚动进入视口时顺滑上浮
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const el = toolsHeadRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
      setToolsHeadReveal("hidden");
      const id = requestAnimationFrame(() => setToolsHeadReveal("visible"));
      return () => cancelAnimationFrame(id);
    }
    setToolsHeadReveal("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setToolsHeadReveal("visible");
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function scrollToTools() {
    document.getElementById("tools")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  return (
    <>
      {/* 第一幕：100% 全屏封面，四隅平衡构图：左上主导航、右上 QQ 交流群、左下字标与社交、右下自研产品展区 */}
      <section className="relative isolate flex min-h-svh flex-col justify-between gap-12 overflow-hidden pt-3 pb-24 text-on-scene md:pt-4 md:pb-[clamp(132px,16.5vh,228px)] min-[120rem]:pt-[22px]">
        <HeroBackdrop />
        {/* 纯黑中性渐变遮罩，无绿偏，底部无缝溶入 #090909 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-1 bg-[linear-gradient(180deg,rgba(9,9,9,0.14)_0%,rgba(9,9,9,0.22)_50%,rgba(9,9,9,0.38)_78%,rgba(9,9,9,0.86)_94%,var(--scene-veil-end)_100%)]"
        />

        <HeroCommunity groups={communityGroups} />

        <div
          className={cn(
            "wrap relative z-1 grid items-end gap-8 md:gap-10",
            feature
              ? "min-[68.75rem]:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] min-[68.75rem]:gap-16"
              : "min-[75rem]:grid-cols-[minmax(0,1fr)_minmax(34.5rem,clamp(34.5rem,42.5vw,74rem))] min-[75rem]:gap-9 xl:gap-14",
          )}
        >
          <div className="min-w-0">
            <h1 className="m-0 animate-mist-in text-on-scene">
              <span className="sr-only">{site.name}</span>
              <Wordmark className="h-[clamp(50px,5.1vw,168px)] w-auto" />
            </h1>
            <p className="mt-[clamp(16px,1.35vw,34px)] mb-0 max-w-[34em] animate-mist-in text-[clamp(19px,1.5vw,42px)] leading-[1.5] font-bold tracking-[0.015em] text-on-scene/95 [animation-delay:70ms]">
              {site.tagline}
            </p>
            <nav
              aria-label="社交平台"
              className="mt-[clamp(22px,1.9vw,46px)] flex flex-wrap items-center gap-[clamp(8px,0.7vw,18px)]"
            >
              {site.social.map((link, idx) => (
                <ExternalLink
                  key={link.id}
                  link={link}
                  style={{ animationDelay: `${140 + idx * 45}ms` }}
                  className="squircle focus-ring press group inline-flex h-[clamp(44px,2.8vw,68px)] animate-mist-in items-center gap-[0.5em] rounded-md border border-[rgba(255,255,255,0.16)] bg-[rgba(14,16,16,0.40)] px-[clamp(14px,1.08vw,28px)] text-[clamp(14.5px,0.96vw,24px)] font-bold tracking-[0.01em] text-on-scene/88 shadow-inner-light [backdrop-filter:blur(20px)_saturate(1.35)] hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.36)] hover:bg-[rgba(255,255,255,0.11)] hover:text-on-scene"
                >
                  <SocialIcon id={link.id} className="opacity-85 transition-opacity duration-(--dur-base) ease-out group-hover:opacity-100" />
                  <span>{link.label}</span>
                  <ArrowUpRight
                    aria-hidden
                    className="size-[0.9em] opacity-55 transition-[translate,opacity] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                  />
                </ExternalLink>
              ))}
            </nav>
          </div>

          {feature ? (
            <MistPanel className="grid animate-mist-in gap-3 p-4 [animation-delay:240ms] md:gap-4 md:p-5">
              <div className="flex items-baseline justify-between text-caption text-on-scene-muted">
                <b className="text-ui font-semibold text-on-scene">最新一期</b>
                <span>{formatDate(latest.publishedAt, data.fetchedAt)} 发布</span>
              </div>
              <VideoItem video={latest} fetchedAt={data.fetchedAt} variant="feature" eager sizes="(min-width: 1100px) 540px, 100vw" />
            </MistPanel>
          ) : (
            <HeroProducts products={featuredProducts} onViewAll={scrollToTools} />
          )}
        </div>

        {feature ? (
          <div className="wrap relative z-1 mt-[clamp(24px,2.4vw,42px)]">
            <HeroProducts products={featuredProducts} onViewAll={scrollToTools} layout="row" />
          </div>
        ) : null}

        {/* 正中淡淡的向下引导箭头 */}
        <button
          type="button"
          onClick={scrollToTools}
          aria-label="向下查看小工具"
          className={cn(
            "focus-ring group absolute bottom-3 left-1/2 z-10 flex min-h-11 min-w-11 -translate-x-1/2 cursor-pointer flex-col items-center justify-center rounded-full text-on-scene/70 transition-[opacity,color,translate] duration-(--dur-gentle) ease-out hover:text-on-scene md:bottom-5",
            cueHidden && "pointer-events-none translate-y-2.5 opacity-0",
          )}
        >
          <span
            aria-hidden
            className="h-6 w-px origin-top bg-gradient-to-b from-transparent to-current animate-[cue-stem_2.6s_ease-in-out_infinite]"
          />
          <ChevronDown
            aria-hidden
            className="-mt-2 size-4.5 stroke-[1.5] animate-[cue-float_2.6s_ease-in-out_infinite] transition-[translate] duration-(--dur-base) ease-out group-hover:translate-y-0.5"
          />
        </button>
      </section>

      {/* 可选视频区（showVideos 为 true 时显示） */}
      {showVideos && recent.length ? (
        <div className="wrap">
          <section className="pt-20 md:pt-28">
            <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 md:mb-8">
              <h2 className="m-0 text-title-2 md:text-title-1">最近的视频</h2>
              <Link to="/works/" prefetch="render" className="focus-ring ml-auto inline-flex items-center gap-1.5 rounded-xs text-ui text-sky-text max-md:min-h-11">
                全部视频
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <div className="-mx-4 grid snap-x snap-mandatory scroll-px-4 auto-cols-[264px] grid-flow-col gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:auto-cols-auto md:grid-flow-row md:grid-cols-2 md:gap-x-6 md:gap-y-10 md:overflow-visible md:px-0 md:pb-0 min-[68.75rem]:grid-cols-3">
              {recent.slice(0, 6).map((v, i) => (
                <VideoItem
                  key={v.bvid}
                  video={v}
                  fetchedAt={data.fetchedAt}
                  className={cn(
                    "snap-start",
                    i === 0 && "md:col-span-2 md:[&_h3]:text-title-3 min-[68.75rem]:row-span-2",
                    i === 5 && "md:max-[68.75rem]:hidden",
                  )}
                  sizes={i === 0 ? "(min-width: 768px) 792px, 264px" : "(min-width: 1100px) 384px, (min-width: 768px) 50vw, 264px"}
                />
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {/* 第二幕：纯黑灰白全屏小工具情绪网格展区 */}
      <section
        id="tools"
        className="relative flex min-h-[calc(100svh-116px)] flex-col justify-center bg-[radial-gradient(58%_36%_at_50%_0%,rgba(255,255,255,0.03),transparent_72%)] pt-20 pb-8 md:pt-24 md:pb-10"
      >
        <div className="wrap">
          <div
            ref={toolsHeadRef}
            data-reveal={toolsHeadReveal}
            className={cn("mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-12", toolsHeadReveal && "reveal-item")}
          >
            <div>
              <h2 className="m-0 text-title-2 tracking-[0.01em] md:text-title-1">趁手的小工具</h2>
              <p className="mt-2.5 mb-0 text-[clamp(14px,0.9vw,20px)] font-normal text-ink-muted">打开就能用，多数只在你的浏览器里本地处理，不上传文件。</p>
            </div>
            <Link
              to="/tools/"
              prefetch="render"
              className="focus-ring group inline-flex items-center gap-1.5 rounded-xs text-[clamp(14px,0.88vw,19px)] font-bold text-ink-muted transition-colors duration-(--dur-base) ease-out hover:text-ink max-md:min-h-11"
            >
              <span>全部工具</span>
              <ArrowRight aria-hidden className="size-[1em] transition-[translate] duration-(--dur-base) ease-out group-hover:translate-x-1" />
            </Link>
          </div>
          <ToolGrid scrollReveal />
        </div>
      </section>
    </>
  );
}
