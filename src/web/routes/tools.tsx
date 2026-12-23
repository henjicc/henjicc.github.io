import { henjiAiPs, sayIt } from "~/content/site";
import { ToolsPage } from "~/pages/ToolsPage";
import { pageMeta, SITE_ORIGIN } from "~/shell/meta";
import { liveTools, toolPath } from "~/tools/lookup";

export const meta = () =>
  pageMeta({
    title: "小工具",
    description: "痕继痕迹写的小工具，打开就能用，多数工具只在你的浏览器里处理文件。",
    path: "/tools/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "小工具 · 痕继痕迹",
      url: `${SITE_ORIGIN}/tools/`,
      description: "痕继痕迹开发的纯前端浏览器小工具、桌面开源语音工具与 Photoshop AI 插件集合。",
      inLanguage: "zh-CN",
      mainEntity: {
        "@type": "ItemList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: sayIt.name,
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
    },
  });

export default function Tools() {
  return <ToolsPage />;
}
