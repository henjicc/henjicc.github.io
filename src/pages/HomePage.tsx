import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { VideosFile } from "~/content/schema";
import { showChannelStats, showVideos, site } from "~/content/site";
import { formatCount, formatDate } from "~/content/videos";
import { ExternalLink } from "~/shell/links";
import { prefersReducedMotion } from "~/shell/media";
import { cn } from "~/ui/lib/utils";
import { MistPanel } from "~/ui/mist-panel";
import { sceneUrl } from "./scene";
import { ToolGrid } from "./ToolGrid";
import { VideoItem } from "./VideoItem";

/** 频道数据自然散文呈现（替代仪表盘式三栏 KPI 卡片）。 */
function ChannelProse({ profile }: { profile: VideosFile["profile"] }) {
  const parts: ReactNode[] = [];
  if (profile.followers !== null) {
    parts.push(
      <span key="followers">
        在哔哩哔哩有 <b className="font-num font-medium text-on-scene tabular-nums">{formatCount(profile.followers)}</b> 朋友关注
      </span>,
    );
  }
  if (profile.totalViews !== null) {
    parts.push(
      <span key="views">
        视频累计播放 <b className="font-num font-medium text-on-scene tabular-nums">{formatCount(profile.totalViews)}</b> 次
      </span>,
    );
  }
  if (profile.likes !== null) {
    parts.push(
      <span key="likes">
        获赞 <b className="font-num font-medium text-on-scene tabular-nums">{formatCount(profile.likes)}</b>
      </span>,
    );
  }
  if (!parts.length) return null;
  return (
    <p className="mt-3 mb-0 animate-mist-in text-ui leading-[1.7] font-normal text-on-scene-faint [animation-delay:140ms]">
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? "，" : null}
          {part}
        </span>
      ))}
      。
    </p>
  );
}

export function HomePage({ data }: { data: VideosFile }) {
  const [bili, ...others] = site.social;
  const [latest, ...recent] = data.videos;
  const feature = showVideos && latest;

  const bgRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [cueHidden, setCueHidden] = useState(false);

  // 首屏滚动视差与向下箭头显隐：向下滚时山林轻柔放大沉降、文案渐隐，进入第二屏情绪网格。
  useEffect(() => {
    const reduced = prefersReducedMotion();
    let raf = 0;
    const sync = () => {
      raf = 0;
      const y = window.scrollY;
      setCueHidden(y > 40);
      if (reduced) return;
      const h = window.innerHeight || 800;
      const p = Math.min(1, y / h);
      if (bgRef.current) {
        bgRef.current.style.transform = `translate3d(0, ${(y * 0.2).toFixed(1)}px, 0) scale(${(1 + p * 0.07).toFixed(3)})`;
      }
      if (contentRef.current) {
        contentRef.current.style.transform = `translate3d(0, ${(-y * 0.13).toFixed(1)}px, 0)`;
        contentRef.current.style.opacity = String(Math.max(0, 1 - p * 1.3));
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  function scrollToTools() {
    document.getElementById("tools")?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  return (
    <>
      {/* 第一幕：100% 全屏静林封面 */}
      <section className="relative isolate flex min-h-svh flex-col justify-end overflow-hidden pt-28 pb-20 text-on-scene md:pb-24">
        <div
          ref={bgRef}
          aria-hidden
          className="pointer-events-none absolute -inset-[3%] -z-3 bg-cover bg-[center_28%] bg-no-repeat will-change-transform"
          style={{ backgroundImage: `url(${sceneUrl})` }}
        />
        <div aria-hidden className="fog" />
        {/* 竖向自然遮罩：保留山脊与松林层次，底部丝滑沉入 ground */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-1 bg-[linear-gradient(180deg,var(--scene-veil-top)_0%,var(--scene-veil-mid)_46%,var(--scene-veil-low)_84%,var(--scene-veil-end)_100%)]"
        />

        <div
          ref={contentRef}
          className={cn(
            "wrap relative z-1 grid items-end gap-8 md:gap-12",
            feature && "min-[68.75rem]:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] min-[68.75rem]:gap-16",
          )}
        >
          <div>
            <h1 className="m-0 animate-mist-in text-[48px] leading-[1.04] font-bold tracking-[0.03em] text-on-scene [text-shadow:0_4px_28px_rgba(0,0,0,0.42)] sm:text-[64px] md:text-hero">
              {site.name}
            </h1>
            <p className="mt-4 mb-0 max-w-[30em] animate-mist-in text-[16px] leading-[1.75] text-on-scene-muted [animation-delay:70ms] md:mt-5 md:text-[19px]">
              {site.tagline}
            </p>
            {showChannelStats ? <ChannelProse profile={data.profile} /> : null}
            <nav aria-label="社交平台" className="mt-7 flex animate-mist-in flex-wrap items-center gap-x-6 gap-y-2 text-[14.5px] [animation-delay:200ms]">
              {bili ? (
                <ExternalLink
                  link={bili}
                  className="focus-ring group relative inline-flex min-h-11 items-center gap-1 rounded-xs py-1 text-on-scene transition-opacity duration-(--dur-quick) hover:opacity-100 md:min-h-0"
                >
                  <span>{bili.label}</span>
                  <ArrowUpRight aria-hidden className="size-3.5 text-sky-text transition-transform duration-(--dur-quick) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  <span aria-hidden className="absolute inset-x-0 bottom-0 h-[1.5px] bg-sky/90 transition-colors duration-(--dur-quick) group-hover:bg-sky" />
                </ExternalLink>
              ) : null}
              {others.map((link) => (
                <ExternalLink
                  key={link.id}
                  link={link}
                  className="focus-ring group relative inline-flex min-h-11 items-center gap-1 rounded-xs py-1 text-on-scene/88 transition-colors duration-(--dur-quick) hover:text-on-scene md:min-h-0"
                >
                  <span>{link.label}</span>
                  <ArrowUpRight
                    aria-hidden
                    className="size-3.5 opacity-65 transition-[transform,opacity] duration-(--dur-quick) group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                  />
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-px bg-[rgba(255,255,255,0.26)] transition-colors duration-(--dur-quick) group-hover:bg-sky"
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
          ) : null}
        </div>

        {/* 正中淡淡的向下引导箭头 */}
        <button
          type="button"
          onClick={scrollToTools}
          aria-label="向下查看小工具"
          className={cn(
            "focus-ring group absolute bottom-4 left-1/2 z-10 flex min-h-11 min-w-11 -translate-x-1/2 cursor-pointer flex-col items-center justify-center rounded-full text-on-scene/70 [filter:drop-shadow(0_2px_10px_rgba(0,0,0,0.55))] transition-[opacity,color,transform] duration-(--dur-gentle) ease-out hover:text-on-scene md:bottom-6",
            cueHidden && "pointer-events-none translate-y-2.5 opacity-0",
          )}
        >
          <span
            aria-hidden
            className="h-5.5 w-px origin-top bg-gradient-to-b from-transparent to-current animate-[cue-stem_2.6s_ease-in-out_infinite]"
          />
          <ChevronDown
            aria-hidden
            className="-mt-2 size-4.5 stroke-[1.5] animate-[cue-float_2.6s_ease-in-out_infinite] transition-transform duration-(--dur-quick) group-hover:translate-y-0.5"
          />
        </button>
      </section>

      {/* 可选视频区（showVideos 为 true 时显示） */}
      {showVideos && recent.length ? (
        <div className="wrap">
          <section className="pt-20 md:pt-28">
            <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1 md:mb-8">
              <h2 className="m-0 text-title-2 md:text-title-1">最近的视频</h2>
              <Link to="/works/" viewTransition className="focus-ring ml-auto inline-flex items-center gap-1.5 rounded-xs text-ui text-sky-text max-md:min-h-11">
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

      {/* 第二幕：相对全屏的小工具情绪网格展区 */}
      <section
        id="tools"
        className="relative flex min-h-[calc(100svh-116px)] flex-col justify-center bg-[radial-gradient(60%_38%_at_50%_0%,rgba(6,182,255,0.045),transparent_72%)] pt-20 pb-8 md:pt-24 md:pb-10"
      >
        <div className="wrap">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-10">
            <div>
              <h2 className="m-0 text-title-2 tracking-[0.01em] md:text-title-1">趁手的小工具</h2>
              <p className="mt-2 mb-0 text-ui font-normal text-ink-muted">打开就能用，多数只在你的浏览器里本地处理，不上传文件。</p>
            </div>
            <Link
              to="/tools/"
              viewTransition
              className="focus-ring group inline-flex items-center gap-1.5 rounded-xs text-ui text-ink-muted transition-colors duration-(--dur-quick) hover:text-sky-text max-md:min-h-11"
            >
              <span>全部工具</span>
              <ArrowRight aria-hidden className="size-4 transition-transform duration-(--dur-quick) group-hover:translate-x-0.5" />
            </Link>
          </div>
          <ToolGrid />
        </div>
      </section>
    </>
  );
}
