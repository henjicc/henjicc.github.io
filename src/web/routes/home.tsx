import { henjiAiPs, sayIt, showVideos, site } from "~/content/site";
import { videoFile } from "~/content/video-data";
import { HomePage } from "~/pages/HomePage";
import { sceneWebpUrl } from "~/pages/scene";
import { wordmarkUrl } from "~/ui/wordmark";
import type { ShellHandle } from "~/shell/handle";
import { pageMeta, personSchema, SITE_ORIGIN } from "~/shell/meta";
import { liveTools, toolPath } from "~/tools/lookup";
import type { Route } from "./+types/home";

export const meta = () =>
  pageMeta({
    path: "/",
    description:
      "B 站 AI 科技区 UP 主「痕继痕迹」(henjicc) 的个人主页与免费工具箱，开源维护「说吧!」(SayIt) AI 语音工具、「痕迹 AI（Photoshop 版）」插件及加个水印、随机抽取、批量文本处理等纯浏览器本地工具。",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          "@id": `${SITE_ORIGIN}/#website`,
          name: site.name,
          alternateName: ["henjicc", "痕继痕迹小工具箱"],
          url: `${SITE_ORIGIN}/`,
          description: site.tagline,
          inLanguage: "zh-CN",
          author: { "@id": `${SITE_ORIGIN}/#person` },
          publisher: { "@id": `${SITE_ORIGIN}/#person` },
        },
        personSchema(),
        {
          "@type": "ItemList",
          "@id": `${SITE_ORIGIN}/#featured-products`,
          name: "痕继痕迹开源产品与免费小工具",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: `${sayIt.name} (SayIt)`,
              description: sayIt.summary,
              url: sayIt.href,
            },
            {
              "@type": "ListItem",
              position: 2,
              name: henjiAiPs.name,
              description: henjiAiPs.summary,
              url: henjiAiPs.href,
            },
            ...liveTools.map((tool, index) => ({
              "@type": "ListItem",
              position: index + 3,
              name: tool.name,
              description: tool.summary,
              url: `${SITE_ORIGIN}${toolPath(tool.id)}`,
            })),
          ],
        },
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
