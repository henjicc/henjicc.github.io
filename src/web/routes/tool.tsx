import { NotFoundPage } from "~/pages/NotFoundPage";
import { ToolPage } from "~/pages/ToolPage";
import { toolIdFromParams, type ShellHandle } from "~/shell/handle";
import { breadcrumbSchema } from "~/shell/breadcrumb";
import { pageMeta, SITE_ORIGIN } from "~/shell/meta";
import { getLiveTool, toolPath } from "~/tools/lookup";
import type { Route } from "./+types/tool";

interface ToolSeoExtra {
  readonly alternateName: readonly string[];
  readonly applicationSubCategory: string;
  readonly featureList: readonly string[];
  readonly faqs: ReadonlyArray<{ readonly q: string; readonly a: string }>;
}

const TOOL_SEO_EXTRA: Record<string, ToolSeoExtra> = {
  watermark: {
    alternateName: ["在线图片加水印", "批量加水印工具", "无上传图片水印"],
    applicationSubCategory: "Image Editing & Watermarking",
    featureList: [
      "100% 浏览器本地处理，不上传图片到服务器",
      "支持文字水印与图片 Logo 水印，画布直接拖拽定位",
      "支持九宫格锚点与整张图片无限平铺水印",
      "支持 WebGPU 硬件加速、批量导出 ZIP 与保留原图 EXIF 信息",
    ],
    faqs: [
      {
        q: "「加个水印」会把我的照片上传到服务器吗？",
        a: "不会。所有图片解码、水印渲染与导出都在你的浏览器本地完成，不会向服务器上传原图，断网状态下也可正常处理。",
      },
      {
        q: "给图片加水印后会丢失原图的 EXIF 拍摄信息吗？",
        a: "不会。导出时默认支持保留原始 JPEG 等图片的 EXIF 元数据，并支持自定义画质与格式批量导出。",
      },
      {
        q: "支持整张图防盗平铺水印和批量处理吗？",
        a: "支持。除单点拖拽与九宫格定位外，一键即可切换为全图倾斜平铺水印，并支持多图批量加水印后一键打包下载。",
      },
    ],
  },
  "random-picker": {
    alternateName: ["在线随机点名器", "全屏抽奖工具", "课堂随机抽签"],
    applicationSubCategory: "Random Draw & Classroom Picker",
    featureList: [
      "纯浏览器本地运行，无需注册登录，名单不上传服务器",
      "支持 Excel/CSV 表格、纯文本与 JSON 导入名单，支持快速生成连续号码段",
      "支持全屏点名与抽奖动效、不重复抽取与抽取历史回溯",
    ],
    faqs: [
      {
        q: "「随机抽取」支持导入 Excel 或 CSV 名单吗？",
        a: "支持。可直接导入 Excel、CSV、纯文本或 JSON 名单，也可以直接按起止范围生成连续学号/抽奖号码，全部在本地浏览器内解析。",
      },
      {
        q: "适合课堂点名或公司年会大屏抽奖吗？",
        a: "非常适合。提供全屏大字动效模式，支持单抽、连抽与不重复抽取，免费无广告且打开网页就能用。",
      },
    ],
  },
  "batch-text": {
    alternateName: ["在线批量文本清洗", "正则批量替换工具", "AI 批量文本改写"],
    applicationSubCategory: "Text Processing & Batch Automation",
    featureList: [
      "默认纯浏览器本地规则与正则流水线，支持去重、清洗、替换、格式化",
      "支持多文件批量导入、剪贴板粘贴、实时左右 Diff 对比与一键打包导出",
      "可选自备 OpenAI 兼容大模型 API Key，对批量文本执行统一改写、翻译与总结",
    ],
    faqs: [
      {
        q: "「批量文本处理」需要付费或登录吗？",
        a: "不需要。工具本身完全免费且无需注册登录，本地正则与规则清洗流水线 100% 离线运行在浏览器中。",
      },
      {
        q: "AI 批量改写和翻译如何使用？安全吗？",
        a: "如需批量 AI 改写、翻译或总结，可填入你自己准备的 OpenAI 兼容大模型 API Key，请求直接从浏览器发往你配置的接口地址，不经作者服务器中转。",
      },
    ],
  },
};

export const meta = ({ params }: Route.MetaArgs) => {
  const tool = getLiveTool(toolIdFromParams(params));
  if (!tool) return pageMeta({ title: "找不到这个页面", noindex: true });
  const path = toolPath(tool.id);
  const fullUrl = `${SITE_ORIGIN}${path}`;
  const extra = TOOL_SEO_EXTRA[tool.id];
  return pageMeta({
    title: tool.name,
    description: tool.summary,
    path,
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebApplication",
          "@id": `${fullUrl}#app`,
          name: tool.name,
          ...(extra ? { alternateName: extra.alternateName, applicationSubCategory: extra.applicationSubCategory } : {}),
          description: tool.summary,
          url: fullUrl,
          applicationCategory: "UtilitiesApplication",
          operatingSystem: "Any",
          browserRequirements: "Requires modern web browser",
          inLanguage: "zh-CN",
          isAccessibleForFree: true,
          isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
          ...(tool.keywords?.length ? { keywords: tool.keywords.join(", ") } : {}),
          ...(extra ? { featureList: extra.featureList } : {}),
          offers: {
            "@type": "Offer",
            price: "0",
            priceCurrency: "CNY",
          },
          author: {
            "@id": `${SITE_ORIGIN}/#person`,
          },
        },
        breadcrumbSchema([
          { name: "痕继痕迹", url: `${SITE_ORIGIN}/` },
          { name: "小工具", url: `${SITE_ORIGIN}/tools/` },
          { name: tool.name, url: fullUrl },
        ]),
        ...(extra?.faqs.length
          ? [
              {
                "@type": "FAQPage",
                "@id": `${fullUrl}#faq`,
                mainEntity: extra.faqs.map((item) => ({
                  "@type": "Question",
                  name: item.q,
                  acceptedAnswer: {
                    "@type": "Answer",
                    text: item.a,
                  },
                })),
              },
            ]
          : []),
      ],
    },
  });
};
export const handle: ShellHandle = { tool: true };

export default function Tool({ params }: Route.ComponentProps) {
  const tool = getLiveTool(toolIdFromParams(params));
  return tool ? <ToolPage tool={tool} /> : <NotFoundPage />;
}
