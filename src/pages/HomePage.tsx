import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { VideosFile } from "~/content/schema";
import { sayIt, showChannelStats, showVideos, site } from "~/content/site";
import { formatCount, formatDate } from "~/content/videos";
import { ExternalLink } from "~/shell/links";
import { prefersReducedMotion } from "~/shell/media";
import { cn } from "~/ui/lib/utils";
import { MistPanel } from "~/ui/mist-panel";
import { SayItIcon } from "~/ui/sayit-icon";
import { SocialIcon } from "~/ui/social-icon";
import { Wordmark } from "~/ui/wordmark";
import { sceneUrl } from "./scene";
import { ToolGrid } from "./ToolGrid";
import { VideoItem } from "./VideoItem";

/** 频道数据自然散文呈现（替代仪表盘式三栏 KPI 卡片）。 */
function ChannelProse({ profile }: { profile: VideosFile["profile"] }) {
  const parts: ReactNode[] = [];
  if (profile.followers !== null) {
    parts.push(
      <span key="followers">
        在哔哩哔哩有 <b className="font-num font-bold text-on-scene tabular-nums">{formatCount(profile.followers)}</b> 朋友关注
      </span>,
    );
  }
  if (profile.totalViews !== null) {
    parts.push(
      <span key="views">
        视频累计播放 <b className="font-num font-bold text-on-scene tabular-nums">{formatCount(profile.totalViews)}</b> 次
      </span>,
    );
  }
  if (profile.likes !== null) {
    parts.push(
      <span key="likes">
        获赞 <b className="font-num font-bold text-on-scene tabular-nums">{formatCount(profile.likes)}</b>
      </span>,
    );
  }
  if (!parts.length) return null;
  return (
    <p className="mt-[clamp(10px,0.85vw,22px)] mb-0 animate-mist-in text-[clamp(15px,1.18vw,30px)] leading-[1.68] font-normal text-on-scene/80 [animation-delay:140ms]">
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

/**
 * 首屏背景照片：配合路由级 preload 提前拉取，在纯黑灰过渡底色上从柔和模糊平滑清晰浮现，避免图片解码后突然蹦出。
 */
function HeroBackdrop() {
  const imgRef = useRef<HTMLImageElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    let alive = true;
    const reveal = () => {
      const done = () => {
        if (!alive) return;
        requestAnimationFrame(() => {
          if (alive) setReady(true);
        });
      };
      if (typeof img.decode === "function") {
        img.decode().then(done, done);
      } else {
        done();
      }
    };
    if (img.complete && img.naturalWidth > 0) {
      reveal();
    } else {
      img.addEventListener("load", reveal, { once: true });
      img.addEventListener("error", () => alive && setReady(true), { once: true });
    }
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-2 overflow-hidden bg-[linear-gradient(180deg,#1d2022_0%,#111214_48%,#090909_100%)]">
      <img
        ref={imgRef}
        src={sceneUrl}
        alt=""
        fetchPriority="high"
        decoding="async"
        className={cn(
          "h-full w-full object-cover object-[center_28%] transition-[opacity,filter,transform] duration-[950ms] ease-out will-change-[opacity,filter,transform]",
          ready ? "scale-100 opacity-100 blur-0" : "scale-[1.06] opacity-0 blur-[20px]",
        )}
      />
    </div>
  );
}

export function HomePage({ data }: { data: VideosFile }) {
  const [bili, ...others] = site.social;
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
      {/* 第一幕：100% 全屏封面，16:9 靠左舒展排版 + 演示创黑 FLY 矢量字标 + 「说吧!」毛玻璃主推条 */}
      <section className="relative isolate flex min-h-svh flex-col justify-end overflow-hidden pt-24 pb-28 text-on-scene md:pb-[clamp(132px,16.5vh,228px)]">
        <HeroBackdrop />
        {/* 纯黑中性渐变遮罩，无绿偏，底部无缝溶入 #090909 */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-1 bg-[linear-gradient(180deg,rgba(9,9,9,0.14)_0%,rgba(9,9,9,0.22)_50%,rgba(9,9,9,0.38)_78%,rgba(9,9,9,0.86)_94%,var(--scene-veil-end)_100%)]"
        />

        <div
          className={cn(
            "wrap relative z-1 grid items-end gap-8 md:gap-12",
            feature && "min-[68.75rem]:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] min-[68.75rem]:gap-16",
          )}
        >
          <div className="max-w-[min(92rem,78vw)]">
            <h1 className="m-0 animate-mist-in text-on-scene">
              <span className="sr-only">{site.name}</span>
              <Wordmark className="h-[clamp(50px,5.1vw,168px)] w-auto [filter:drop-shadow(0_8px_32px_rgba(0,0,0,0.52))]" />
            </h1>
            <p className="mt-[clamp(16px,1.35vw,34px)] mb-0 max-w-[34em] animate-mist-in text-[clamp(19px,1.55vw,42px)] leading-[1.5] font-bold tracking-[0.015em] text-on-scene/95 [animation-delay:70ms]">
              {site.tagline}
            </p>
            {showChannelStats ? <ChannelProse profile={data.profile} /> : null}
            <nav
              aria-label="社交平台"
              className="mt-[clamp(22px,1.9vw,46px)] flex flex-wrap items-center gap-[clamp(10px,0.85vw,20px)]"
            >
              {bili ? (
                <ExternalLink
                  link={bili}
                  className="focus-ring press group inline-flex h-[clamp(44px,2.85vw,70px)] animate-mist-in items-center gap-[0.55em] rounded-lg border border-[rgba(255,255,255,0.24)] bg-[rgba(255,255,255,0.10)] px-[clamp(16px,1.3vw,32px)] text-[clamp(15px,1.04vw,26px)] font-bold tracking-[0.01em] text-on-scene shadow-inner-light [backdrop-filter:blur(20px)_saturate(1.35)] [animation-delay:200ms] transition-[background-color,border-color,color,scale,translate] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.48)] hover:bg-[rgba(255,255,255,0.18)]"
                >
                  <SocialIcon id={bili.id} className="opacity-95 transition-opacity duration-(--dur-base) ease-out group-hover:opacity-100" />
                  <span>{bili.label}</span>
                  <ArrowUpRight aria-hidden className="size-[0.9em] opacity-75 transition-[translate,opacity] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </ExternalLink>
              ) : null}
              {others.map((link) => (
                <ExternalLink
                  key={link.id}
                  link={link}
                  className="focus-ring press group inline-flex h-[clamp(44px,2.85vw,70px)] animate-mist-in items-center gap-[0.55em] rounded-lg border border-[rgba(255,255,255,0.16)] bg-[rgba(14,16,16,0.40)] px-[clamp(16px,1.3vw,32px)] text-[clamp(15px,1.04vw,26px)] font-bold tracking-[0.01em] text-on-scene/88 shadow-inner-light [backdrop-filter:blur(20px)_saturate(1.35)] [animation-delay:200ms] transition-[background-color,border-color,color,scale,translate] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.36)] hover:bg-[rgba(255,255,255,0.11)] hover:text-on-scene"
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
          ) : null}
        </div>

        {/* 首屏底部主推条：与上方平台按钮保持完全一致的毛玻璃模糊度与清透层次 */}
        <div className="wrap relative z-1 mt-[clamp(24px,2.4vw,42px)]">
          <div className="squircle-cta group/glass relative flex w-full max-w-[min(100%,72rem)] animate-mist-in flex-col gap-3.5 rounded-[22px] border border-[rgba(255,255,255,0.22)] bg-[rgba(255,255,255,0.08)] px-4 py-3.5 shadow-inner-light [backdrop-filter:blur(20px)_saturate(1.35)] [animation-delay:260ms] transition-[background-color,border-color] duration-(--dur-base) ease-out hover:border-[rgba(255,255,255,0.36)] hover:bg-[rgba(255,255,255,0.12)] sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5 sm:py-4">
            <div className="flex min-w-0 items-center gap-3.5 sm:gap-4">
              <SayItIcon
                size={48}
                className="size-11 flex-none [filter:drop-shadow(0_6px_16px_rgba(31,92,224,0.34))] transition-transform duration-(--dur-base) ease-out group-hover/glass:scale-[1.04] sm:size-12"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <a
                    href={sayIt.href}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring rounded-xs text-[clamp(16px,1.08vw,20px)] font-bold tracking-[0.01em] text-on-scene after:absolute after:inset-0"
                  >
                    {sayIt.name}
                  </a>
                  <span className="text-[12.5px] font-medium text-on-scene/68">
                    {sayIt.badge} · {sayIt.platforms}
                  </span>
                </div>
                <p className="mt-0.5 mb-0 text-[clamp(13px,0.85vw,15px)] leading-[1.48] text-on-scene/80 sm:truncate">{sayIt.tagline}</p>
              </div>
            </div>

            <div className="relative z-10 flex flex-none items-center justify-between gap-4 sm:justify-end sm:gap-5">
              <a
                href={sayIt.github}
                target="_blank"
                rel="noreferrer"
                className="focus-ring inline-flex min-h-10 items-center rounded-sm px-1 text-[13.5px] font-medium text-on-scene/75 transition-colors duration-(--dur-quick) hover:text-on-scene"
              >
                GitHub
              </a>
              <a
                href={sayIt.href}
                target="_blank"
                rel="noreferrer"
                className="squircle-cta focus-ring press inline-flex h-10 items-center gap-1.5 rounded-[14px] border border-[rgba(255,255,255,0.38)] bg-[rgba(255,255,255,0.18)] px-4.5 text-[14px] font-bold tracking-[0.01em] text-on-scene shadow-inner-light transition-[background-color,border-color,scale] duration-(--dur-quick) hover:border-[rgba(255,255,255,0.58)] hover:bg-[rgba(255,255,255,0.28)]"
              >
                <span>立即体验</span>
                <ArrowUpRight aria-hidden className="size-4" />
              </a>
            </div>
          </div>
        </div>

        {/* 正中淡淡的向下引导箭头 */}
        <button
          type="button"
          onClick={scrollToTools}
          aria-label="向下查看小工具"
          className={cn(
            "focus-ring group absolute bottom-3 left-1/2 z-10 flex min-h-11 min-w-11 -translate-x-1/2 cursor-pointer flex-col items-center justify-center rounded-full text-on-scene/70 [filter:drop-shadow(0_2px_10px_rgba(0,0,0,0.55))] transition-[opacity,color,translate] duration-(--dur-gentle) ease-out hover:text-on-scene md:bottom-5",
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
