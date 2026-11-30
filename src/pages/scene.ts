import type { CSSProperties } from "react";
// 雾林场景照片（也是旧首页的背景图），用于首页首屏、404 和水印工具卡片微场景。
import sceneUrl from "../../imgs/BG01.jpg";

export { sceneUrl };
export const sceneStyle = { "--scene-img": `url(${sceneUrl})` } as CSSProperties;
