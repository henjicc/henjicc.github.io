import type { CSSProperties } from "react";
// 雾林场景照片（也是旧首页的背景图），用于首页首屏、404 和水印工具卡片微场景。
// WebP 版本体积小 33% 且解码极快，BG01.jpg 保留作 <picture> 兜底与通用 CSS 背景。
import sceneUrl from "../../imgs/BG01.jpg";
import sceneWebpUrl from "../../imgs/BG01.webp";

export { sceneUrl, sceneWebpUrl };
export const sceneStyle = { "--scene-img": `url(${sceneWebpUrl})` } as CSSProperties;
