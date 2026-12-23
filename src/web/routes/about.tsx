import { site } from "~/content/site";
import { videoFile } from "~/content/video-data";
import { AboutPage } from "~/pages/AboutPage";
import { breadcrumbSchema } from "~/shell/breadcrumb";
import { pageMeta, personSchema, SITE_ORIGIN } from "~/shell/meta";
import type { Route } from "./+types/about";

export const meta = () =>
  pageMeta({
    title: "关于",
    description: `关于 ${site.name}：${site.tagline} 开源维护「说吧!」(SayIt) 与「痕迹 AI（Photoshop 版）」等免费工具。`,
    path: "/about/",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "ProfilePage",
          "@id": `${SITE_ORIGIN}/about/#page`,
          name: `关于 · ${site.name}`,
          url: `${SITE_ORIGIN}/about/`,
          inLanguage: "zh-CN",
          isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
          mainEntity: personSchema(),
        },
        breadcrumbSchema([
          { name: "痕继痕迹", url: `${SITE_ORIGIN}/` },
          { name: "关于", url: `${SITE_ORIGIN}/about/` },
        ]),
      ],
    },
  });

export function loader() {
  return { profile: videoFile.profile };
}

export default function About({ loaderData }: Route.ComponentProps) {
  return <AboutPage profile={loaderData.profile} />;
}
