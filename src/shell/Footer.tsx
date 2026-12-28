import mpsBeianUrl from "../../icons/mps-beian.png?no-inline";
import { site } from "~/content/site";
import { Logo } from "~/ui/logo";
import { isToy } from "./env";
import { ExternalLink } from "./links";

export function Footer({ showBeian = false }: { showBeian?: boolean }) {
  const showLegal = !isToy && showBeian && Boolean(site.icp || site.mps);

  return (
    <footer className="wrap mt-12 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-line pt-7 pb-10 text-caption text-ink-faint md:mt-16">
      <div className="flex items-center gap-2.5 text-ui font-medium text-ink-muted">
        <Logo size={18} />
        <span>{site.name}</span>
      </div>
      <nav aria-label="平台" className="flex flex-wrap gap-5">
        {site.social.map((link) => (
          <ExternalLink
            key={link.id}
            link={link}
            className="focus-ring inline-flex items-center rounded-xs text-ink-muted transition-colors duration-(--dur-quick) hover:text-ink max-md:min-h-11"
          />
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 md:ml-auto">
        {showLegal ? (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 tabular-nums">
              {site.icp ? (
                <a
                  href={site.icp.href}
                  target="_blank"
                  rel="noreferrer"
                  className="focus-ring inline-flex items-center rounded-xs text-ink-faint transition-colors duration-(--dur-quick) hover:text-ink max-md:py-1"
                >
                  {site.icp.label}
                </a>
              ) : null}
              {site.mps ? (
                <a
                  href={site.mps.href}
                  target="_blank"
                  rel="noreferrer"
                  className="group focus-ring inline-flex items-center gap-1.5 rounded-xs text-ink-faint transition-colors duration-(--dur-quick) hover:text-ink max-md:py-1"
                >
                  {/* 官方警徽图标视觉重心略偏下，微抬 0.5px 与中文字号基线对齐，弱饱和融入暗底、悬停还原 */}
                  <img
                    src={mpsBeianUrl}
                    alt=""
                    width={18}
                    height={20}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="h-3.5 w-auto shrink-0 -translate-y-[0.5px] opacity-75 saturate-75 transition-[opacity,filter] duration-(--dur-quick) select-none group-hover:opacity-100 group-hover:saturate-100"
                  />
                  <span>{site.mps.label}</span>
                </a>
              ) : null}
            </div>
            <span aria-hidden="true" className="hidden h-3 w-px bg-line sm:inline-block" />
          </>
        ) : null}
        {/* 年份在预渲染和访问时可能跨年，不算错误。 */}
        <span suppressHydrationWarning className="tabular-nums">
          © {new Date().getFullYear()} {site.name}
        </span>
      </div>
    </footer>
  );
}
