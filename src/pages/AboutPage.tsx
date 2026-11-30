import { ArrowUpRight } from "lucide-react";
import type { VideosFile } from "~/content/schema";
import { showChannelStats, site } from "~/content/site";
import { ExternalLink } from "~/shell/links";
import { SocialIcon } from "~/ui/social-icon";
import { ChannelStats } from "./ChannelStats";
import { PageTop } from "./PageTop";

// 只放旧站点和设计稿里已有的内容：一句介绍、频道数据、各平台主页。设备清单、联系方式等作者没给出的信息不写。
export function AboutPage({ profile }: { profile: VideosFile["profile"] }) {
  const [bili, ...others] = site.social;
  return (
    <div className="wrap pb-8">
      <PageTop title="关于" />
      <div className="grid max-w-[42em] animate-mist-in gap-10 [animation-delay:40ms]">
        <p className="m-0 text-body-lg font-bold text-ink">
          {site.name}，{site.tagline}
        </p>
        {showChannelStats ? <ChannelStats profile={profile} /> : null}
        <section className="grid gap-4">
          <h2 className="m-0 text-title-3 font-bold">关注我</h2>
          <div className="flex flex-wrap items-center gap-3">
            {bili ? (
              <ExternalLink
                link={bili}
                className="focus-ring press group inline-flex h-11 items-center gap-2 rounded-md border border-line-strong bg-surface-raised px-4 text-ui font-bold text-ink transition-[background-color,border-color,color,scale,translate] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-ink/45"
              >
                <SocialIcon id={bili.id} />
                <span>{bili.label}</span>
                <ArrowUpRight aria-hidden className="size-4 opacity-70 transition-[translate,opacity] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
              </ExternalLink>
            ) : null}
            {others.map((link) => (
              <ExternalLink
                key={link.id}
                link={link}
                className="focus-ring press group inline-flex h-11 items-center gap-2 rounded-md border border-line bg-surface px-4 text-ui font-bold text-ink-muted transition-[background-color,border-color,color,scale,translate] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-line-strong hover:text-ink"
              >
                <SocialIcon id={link.id} />
                <span>{link.label}</span>
                <ArrowUpRight aria-hidden className="size-3.5 opacity-60 transition-[translate,opacity] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
              </ExternalLink>
            ))}
          </div>
        </section>
        {/* LGPL 要求注明用到的库和它的许可证、给出源码地址 */}
        <section className="grid gap-2 border-t border-line pt-6 text-caption text-ink-muted">
          <h2 className="m-0 text-ui font-semibold text-ink">开源许可</h2>
          <p className="m-0">
            水印工具用{" "}
            <a href="https://github.com/hoppergee/heic-to" target="_blank" rel="noreferrer" className="focus-ring rounded-xs text-sky-text underline-offset-2 hover:underline">
              heic-to
            </a>
            （LGPL-3.0）读取 HEIC 照片。
          </p>
        </section>
      </div>
    </div>
  );
}
