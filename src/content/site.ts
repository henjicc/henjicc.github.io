import type { SiteContent, SiteLink } from "./schema";

// 作者公开的主页地址，属于网站内容（原来写在旧首页的“关注我”弹窗里）。
export const biliSpace: SiteLink = {
  id: "bilibili",
  label: "哔哩哔哩",
  href: "https://space.bilibili.com/39337803",
  bili: { type: "space", id: "39337803" },
};

/**
 * 网站上显示哪些内容。2026-11-24 作者决定暂时不在网站上放视频，改回 true 即恢复：
 * 作品页 /works/ 和它的导航入口、首页的最新一期和最近的视频、命令面板的视频组。
 * 关闭时 /works/ 不注册路由，构建不生成它，访问落到 404。视频数据和每天的拉取照旧，频道数据还要用。
 */
export const showVideos: boolean = false;
/** 关于页的频道数据（粉丝、获赞、播放）。 */
export const showChannelStats: boolean = true;

export type ProductPlatform = "windows" | "macos";

export interface FeaturedProduct {
  readonly id: string;
  readonly name: string;
  readonly platforms: readonly ProductPlatform[];
  readonly tagline: string;
  readonly summary: string;
  readonly href: string;
  readonly github?: string;
  readonly keywords: readonly string[];
}

/** 首页首屏右侧展区同时展示的产品上限：最多 5 款，奇数（3/5）或超出 5 款时末格自动补「查看更多」块保持对称。 */
export const HERO_PRODUCT_LIMIT = 5;

export const sayIt = {
  id: "say-it",
  name: "说吧!",
  platforms: ["windows", "macos"],
  tagline: "全能 AI 语音工具，离线听写润色、选区改写与实时双语字幕",
  summary: "离线听写润色、选区改写与实时双语字幕，开源免费的 AI 语音桌面工具。",
  href: "https://henjicc.com/t/sayit/",
  github: "https://github.com/henjicc/say-it",
  keywords: ["sb", "sayit", "say-it", "语音", "听写", "字幕"],
} as const satisfies FeaturedProduct;

export const henjiAiPs = {
  id: "henji-ai-ps",
  name: "痕迹 AI（PS 版）",
  platforms: ["windows", "macos"],
  tagline: "云端大模型与本地 ComfyUI 原生融入 Photoshop，自动对齐校色",
  summary: "Photoshop AI 生图与修图插件，支持多云端模型、本地 ComfyUI 与自动对齐校色。",
  href: "https://henjicc.com/t/henji-ai-ps/",
  github: "https://github.com/henjicc/henji-ai-ps",
  keywords: ["ps", "photoshop", "ai", "henji", "hj", "痕迹", "生图", "修图", "扩图", "comfyui"],
} as const satisfies FeaturedProduct;

/**
 * 首页首屏展区与工具索引的自研产品清单：按优先顺序排列，首屏自动取前 HERO_PRODUCT_LIMIT 项，
 * 后续新增独立产品只需在此追加对象即可自动纳入首屏展示或溢出引导。
 */
export const featuredProducts: readonly FeaturedProduct[] = [sayIt, henjiAiPs];

export interface CommunityGroup {
  readonly id: string;
  readonly name: string;
  readonly productId?: string;
  readonly platform: "qq";
  /** 点击卡片直接跳转的 QQ 加群链接（如 https://qm.qq.com/q/...）。 */
  readonly href: string;
  /** QQ 群号；展示在卡片与弹窗中，弹窗内支持一键复制。 */
  readonly groupNumber: string;
  /** 自定义群二维码路径（可选）；未填时使用内置同风格矢量二维码。 */
  readonly qrSrc?: string;
}

/** 首页首屏右上角直接铺开二维码卡片的数量上限；超出后自动收拢为单个「加入交流群」入口按钮。 */
export const HERO_GROUP_DIRECT_LIMIT = 2;

/**
 * 首页交流群清单：1~2 个群时在桌面端首屏右上角直接展示可扫码、可点击直跳的轻量二维码卡片，
 * 后续新增至 3 个及以上时自动切换为精简「加入交流群」按钮并由弹层集中展示。
 */
export const communityGroups: readonly CommunityGroup[] = [
  {
    id: "say-it-qq",
    name: "说吧! 交流群",
    productId: sayIt.id,
    platform: "qq",
    href: "https://qm.qq.com/q/NtUy2RvRyq",
    groupNumber: "1137972128",
  },
  {
    id: "henji-ai-ps-qq",
    name: "痕迹 AI 交流群",
    productId: henjiAiPs.id,
    platform: "qq",
    href: "https://qm.qq.com/q/KZgLVmDI4g",
    groupNumber: "924929840",
  },
];

export const site = {
  name: "痕继痕迹",
  tagline: "AI 科技区 UP 主。做视频，也写点趁手的小工具。",
  bilibiliUid: "39337803",
  social: [
    biliSpace,
    { id: "douyin", label: "抖音", href: "https://v.douyin.com/iARkHnQ9/" },
    { id: "xiaohongshu", label: "小红书", href: "https://www.xiaohongshu.com/user/profile/5fb11f8c000000000101ee79" },
    { id: "youtube", label: "YouTube", href: "https://www.youtube.com/@henji" },
  ],
  icp: { label: "苏ICP备2026104281号-2", href: "https://beian.miit.gov.cn/" },
  mps: {
    label: "苏公网安备32050602015010号",
    href: "https://beian.mps.gov.cn/#/query/webSearch?code=32050602015010",
  },
} satisfies SiteContent;
