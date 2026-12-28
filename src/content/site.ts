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

export const sayIt = {
  id: "say-it",
  name: "说吧!",
  badge: "开源免费",
  platforms: "Windows / macOS",
  tagline: "全能 AI 语音工具，离线听写润色、选区改写与实时双语字幕",
  summary: "离线听写润色、选区改写与实时双语字幕，开源免费的 AI 语音桌面工具。",
  href: "https://henjicc.com/t/sayit/",
  github: "https://github.com/henjicc/say-it",
  keywords: ["sb", "sayit", "say-it", "语音", "听写", "字幕"],
} as const;

export const henjiAiPs = {
  id: "henji-ai-ps",
  name: "痕迹 AI（PS 版）",
  summary: "Photoshop AI 生图与修图插件，支持多云端模型、本地 ComfyUI 与自动对齐校色。",
  href: "https://henjicc.com/t/henji-ai-ps/",
  github: "https://github.com/henjicc/henji-ai-ps",
  keywords: ["ps", "photoshop", "ai", "henji", "hj", "痕迹", "生图", "修图", "扩图", "comfyui"],
} as const;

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
