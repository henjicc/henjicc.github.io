import { showVideos, site } from "~/content/site";
import { videoFile } from "~/content/video-data";
import { HomePage } from "~/pages/HomePage";
import { sceneWebpUrl } from "~/pages/scene";
import { wordmarkUrl } from "~/ui/wordmark";
import type { ShellHandle } from "~/shell/handle";
import { pageMeta, personSchema, SITE_ORIGIN } from "~/shell/meta";
import type { Route } from "./+types/home";

export const meta = () =>
  pageMeta({
    path: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "@id": `${SITE_ORIGIN}/#website`,
          name: site.name,
          url: `${SITE_ORIGIN}/`,
          description: site.tagline,
          inLanguage: "zh-CN",
          publisher: { "@id": `${SITE_ORIGIN}/#person` },
        },
        personSchema(),
      ],
    },
  });
export const links: Route.LinksFunction = () => [
  { rel: "preload", as: "image", href: sceneWebpUrl, type: "image/webp", fetchPriority: "high" },
  { rel: "preload", as: "image", href: wordmarkUrl, type: "image/svg+xml", fetchPriority: "high" },
];
export const handle: ShellHandle = { header: "scene" };

// 预渲染时运行：首页只用到最新一期和最近 6 期，其余视频不随首页发出去；不显示视频时一期也不发
export function loader() {
  return { ...videoFile, videos: showVideos ? videoFile.videos.slice(0, 7) : [] };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return <HomePage data={loaderData} />;
}
