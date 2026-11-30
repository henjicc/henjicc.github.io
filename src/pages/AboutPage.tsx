import { ArrowUpRight } from "lucide-react";
import type { VideosFile } from "~/content/schema";
import { showChannelStats, site } from "~/content/site";
import { ExternalLink } from "~/shell/links";
import { ChannelStats } from "./ChannelStats";
import { PageTop } from "./PageTop";

// 只放旧站点和设计稿里已有的内容：一句介绍、频道数据、各平台主页。设备清单、联系方式等作者没给出的信息不写。
export function AboutPage({ profile }: { profile: VideosFile["profile"] }) {
  const [bili, ...others] = site.social;
  return (
    <div className="wrap pb-8">
      <PageTop title="关于" />
      <div className="grid max-w-[38em] animate-mist-in gap-10 [animation-delay:40ms]">
        <p className="m-0 text-body-lg text-ink">
          {site.name}，{site.tagline}
        </p>
        {showChannelStats ? <ChannelStats profile={profile} /> : null}
        <section className="grid gap-4">
          <h2 className="m-0 text-title-3">关注我</h2>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
            {bili ? (
              <ExternalLink
                link={bili}
                className="focus-ring group relative inline-flex min-h-11 items-center gap-1 rounded-xs py-1 text-ink transition-colors duration-(--dur-quick) hover:text-sky-text"
              >
                <span>{bili.label}</span>
                <ArrowUpRight aria-hidden className="size-4 text-sky-text transition-transform duration-(--dur-quick) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                <span aria-hidden className="absolute inset-x-0 bottom-1 h-[1.5px] bg-sky" />
              </ExternalLink>
            ) : null}
            {others.map((link) => (
              <ExternalLink
                key={link.id}
                link={link}
                className="focus-ring group relative inline-flex min-h-11 items-center gap-1 rounded-xs py-1 text-ink-muted transition-colors duration-(--dur-quick) hover:text-ink"
              >
                <span>{link.label}</span>
                <ArrowUpRight aria-hidden className="size-3.5 opacity-65 transition-transform duration-(--dur-quick) group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                <span aria-hidden className="absolute inset-x-0 bottom-1 h-px bg-line-strong transition-colors duration-(--dur-quick) group-hover:bg-sky" />
              </ExternalLink>
            ))}
          </div>
        </section>
        {/* LGPL 要求注明用到的库和它的许可证、给出源码地址；MiSans 的许可要求注明字体 */}
        <section className="grid gap-2 border-t border-line pt-6 text-caption text-ink-muted">
          <h2 className="m-0 text-ui font-semibold text-ink">开源许可</h2>
          <p className="m-0">
            水印工具用{" "}
            <a href="https://github.com/hoppergee/heic-to" target="_blank" rel="noreferrer" className="focus-ring rounded-xs text-sky-text underline-offset-2 hover:underline">
              heic-to
            </a>
            （LGPL-3.0）读取 HEIC 照片。
          </p>
          <p className="m-0">全站字体是小米的 MiSans。</p>
        </section>
      </div>
    </div>
  );
}
