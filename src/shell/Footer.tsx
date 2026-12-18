import { site } from "~/content/site";
import { Logo } from "~/ui/logo";
import { isToy } from "./env";
import { ExternalLink } from "./links";

export function Footer() {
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
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 md:ml-auto">
        {!isToy && site.icp ? (
          <a
            href={site.icp.href}
            target="_blank"
            rel="noreferrer"
            className="focus-ring inline-flex items-center rounded-xs text-ink-faint transition-colors duration-(--dur-quick) hover:text-ink max-md:min-h-11"
          >
            {site.icp.label}
          </a>
        ) : null}
        {/* 年份在预渲染和访问时可能跨年，不算错误。 */}
        <span suppressHydrationWarning>
          © {new Date().getFullYear()} {site.name}
        </span>
      </div>
    </footer>
  );
}
