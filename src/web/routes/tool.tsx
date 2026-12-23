import { NotFoundPage } from "~/pages/NotFoundPage";
import { ToolPage } from "~/pages/ToolPage";
import { toolIdFromParams, type ShellHandle } from "~/shell/handle";
import { pageMeta, SITE_ORIGIN } from "~/shell/meta";
import { getLiveTool, toolPath } from "~/tools/lookup";
import type { Route } from "./+types/tool";

export const meta = ({ params }: Route.MetaArgs) => {
  const tool = getLiveTool(toolIdFromParams(params));
  if (!tool) return pageMeta({ title: "找不到这个页面", noindex: true });
  const path = toolPath(tool.id);
  return pageMeta({
    title: tool.name,
    description: tool.summary,
    path,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: tool.name,
      description: tool.summary,
      url: `${SITE_ORIGIN}${path}`,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires modern web browser",
      inLanguage: "zh-CN",
      isAccessibleForFree: true,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "CNY",
      },
      author: {
        "@id": `${SITE_ORIGIN}/#person`,
      },
    },
  });
};
export const handle: ShellHandle = { tool: true };

export default function Tool({ params }: Route.ComponentProps) {
  const tool = getLiveTool(toolIdFromParams(params));
  return tool ? <ToolPage tool={tool} /> : <NotFoundPage />;
}
