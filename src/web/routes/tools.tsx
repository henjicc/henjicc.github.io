import { henjiAiPs, sayIt } from "~/content/site";
import { ToolsPage } from "~/pages/ToolsPage";
import { breadcrumbSchema } from "~/shell/breadcrumb";
import { pageMeta, SITE_ORIGIN } from "~/shell/meta";
import { liveTools, toolPath } from "~/tools/lookup";

export const meta = () =>
  pageMeta({
    title: "小工具",
    description:
      "痕继痕迹开发的免费开源软件与纯前端浏览器小工具：说吧!(SayIt) AI 语音工具、痕迹 AI Photoshop 插件、加个水印、随机抽取、批量文本处理，打开即用。",
    path: "/tools/",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "CollectionPage",
          "@id": `${SITE_ORIGIN}/tools/#page`,
          name: "小工具 · 痕继痕迹",
          url: `${SITE_ORIGIN}/tools/`,
          description: "痕继痕迹开发的纯前端浏览器小工具、桌面开源语音工具与 Photoshop AI 插件集合。",
          inLanguage: "zh-CN",
          isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
          author: { "@id": `${SITE_ORIGIN}/#person` },
          mainEntity: {
            "@type": "ItemList",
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
        },
        breadcrumbSchema([
          { name: "痕继痕迹", url: `${SITE_ORIGIN}/` },
          { name: "小工具", url: `${SITE_ORIGIN}/tools/` },
        ]),
      ],
    },
  });

export default function Tools() {
  return <ToolsPage />;
}
