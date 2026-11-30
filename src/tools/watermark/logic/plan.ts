// 绘制方案：预览、WebGPU 和每一种导出都只用这一个函数算水印画在哪，结果就不会不一致。
// 坐标都是原图的像素；预览和缩小的导出由绘制方整体缩放，不重新计算。
import { CELLS, fontStack, OFFSET_RANGE, ROTATION_RANGE, SIZE_RANGE, type Cell, type MarkSettings, type SizeUnit } from "./settings";

/** 量一行文字在给定 CSS 字体下的宽度。浏览器里用画布的 measureText，测试里传假的。 */
export type Measure = (text: string, font: string) => number;

export const LINE_HEIGHT = 1.2;
/** 文字太小就看不见了，百分比算出来再小也不低于它（原图像素）。 */
export const MIN_FONT_PX = 8;

export type MarkImageInfo = { width: number; height: number };

export type TextContent = {
  kind: "text";
  /** 不含字号的字体族，绘制时拼成 `${fontSize}px ${family}`。 */
  family: string;
  fontSize: number;
  color: string;
  /** 每行相对水印中心的位置（左对齐的起点、垂直居中的基线）。 */
  lines: { text: string; dx: number; dy: number }[];
};
export type ImageContent = { kind: "image"; markId: string; width: number; height: number };

export type TileLayout = {
  cellW: number;
  cellH: number;
  startX: number;
  startY: number;
};

export type DrawPlan = {
  opacity: number;
  /** 弧度，每个水印绕自己的中心转。 */
  rotation: number;
  /** 水印内容占的框（未旋转）。 */
  box: { width: number; height: number };
  content: TextContent | ImageContent;
  /** 每个水印中心的位置（GPU 平铺快速路径传 skipTileCenters 时可为空数组）。 */
  centers: { x: number; y: number }[];
  /** 仅平铺模式提供：与 centers 完全同源的周期参数，供 WebGPU 片元着色器无限平铺采样。 */
  tile?: TileLayout;
};

export function fontCss(fontSize: number, family: string): string {
  return `${fontSize}px ${family}`;
}

/** 百分比：第一行文字宽度占图宽的百分比；像素：直接是字号。 */
export function resolveFontSize(unit: SizeUnit, size: number, imageWidth: number, firstLineWidthAt10px: number): number {
  if (unit === "px") return Math.min(SIZE_RANGE.px.max, Math.max(MIN_FONT_PX, size));
  if (firstLineWidthAt10px <= 0) return MIN_FONT_PX;
  return Math.max(MIN_FONT_PX, ((10 * imageWidth) / firstLineWidthAt10px) * (size / 100));
}

/** 图片水印保持宽高比；百分比是宽度占图宽的百分比，像素是宽度。 */
export function resolveImageMarkSize(unit: SizeUnit, size: number, imageWidth: number, mark: MarkImageInfo): { width: number; height: number } {
  const width = unit === "percent" ? (imageWidth * size) / 100 : Math.max(10, Math.min(imageWidth, size));
  return { width, height: width * (mark.height / mark.width) };
}

export function layoutText(lines: string[], fontSize: number, widthOf: (line: string) => number) {
  const lineHeight = fontSize * LINE_HEIGHT;
  const widths = lines.map(widthOf);
  const width = Math.max(0, ...widths);
  const height = lines.length * lineHeight;
  return {
    width,
    height,
    lines: lines.map((text, i) => ({ text, dx: -widths[i]! / 2, dy: (i - (lines.length - 1) / 2) * lineHeight })),
  };
}

/** 转过之后的外接框。 */
export function rotatedBounds(width: number, height: number, rotation: number) {
  const sin = Math.abs(Math.sin(rotation));
  const cos = Math.abs(Math.cos(rotation));
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

/** 九宫格锚点离图片边缘的安全边距，按短边的比例：贴死边缘时字形的出头部分会被裁掉，看着也挤。 */
export const SAFE_MARGIN = 0.03;

/** 九宫格单个格子的基准锚点（不含偏移）。 */
export function singleAnchor(canvasW: number, canvasH: number, boxW: number, boxH: number, rotation: number, cell: Cell) {
  const b = rotatedBounds(boxW, boxH, rotation);
  const margin = SAFE_MARGIN * Math.min(canvasW, canvasH);
  const anchor = (side: "start" | "middle" | "end", total: number, half: number) =>
    side === "start" ? margin + half : side === "end" ? total - margin - half : total / 2;
  const h = cell.endsWith("left") ? "start" : cell.endsWith("right") ? "end" : "middle";
  const v = cell.startsWith("top") ? "start" : cell.startsWith("bottom") ? "end" : "middle";
  return { x: anchor(h, canvasW, b.width / 2), y: anchor(v, canvasH, b.height / 2) };
}

/**
 * 单个水印：先按格子把外接框放到锚点（四边留安全边距），再按图片宽高的百分比偏移（向右、向下为正），
 * 最后夹紧，保证整个水印在图里。水印比图还大时放在正中。
 */
export function singleCenter(canvasW: number, canvasH: number, boxW: number, boxH: number, rotation: number, cell: Cell, offsetX: number, offsetY: number) {
  const b = rotatedBounds(boxW, boxH, rotation);
  const base = singleAnchor(canvasW, canvasH, boxW, boxH, rotation, cell);
  const x = base.x + (offsetX / 100) * canvasW;
  const y = base.y + (offsetY / 100) * canvasH;
  const clamp = (val: number, half: number, total: number) => (half * 2 >= total ? total / 2 : Math.min(total - half, Math.max(half, val)));
  return { x: clamp(x, b.width / 2, canvasW), y: clamp(y, b.height / 2, canvasH) };
}

const round2 = (v: number) => Math.round(v * 100) / 100 || 0;

/**
 * 画布直拖反算：给定水印目标中心点 (cx, cy)，自动匹配距离最近的九宫格锚点，并算出 0.01% 亚像素精度的偏移百分比。
 * 绝不按 0.5% 粗糙取整，避免拖动时出现阶梯跳动；磁性吸附阈值克制在 0.6%，只在贴近锚点轴线时轻微辅助。
 */
export function matchAnchorFromCenter(
  canvasW: number,
  canvasH: number,
  boxW: number,
  boxH: number,
  rotation: number,
  rawX: number,
  rawY: number,
  snap = true,
): { cell: Cell; offsetX: number; offsetY: number; snapX: number | null; snapY: number | null } {
  const b = rotatedBounds(boxW, boxH, rotation);
  const clamp = (val: number, half: number, total: number) => (half * 2 >= total ? total / 2 : Math.min(total - half, Math.max(half, val)));
  let cx = clamp(rawX, b.width / 2, canvasW);
  let cy = clamp(rawY, b.height / 2, canvasH);

  let bestCell: Cell = "center";
  let bestAnchor = singleAnchor(canvasW, canvasH, boxW, boxH, rotation, "center");
  let bestDist = Infinity;
  for (const cell of CELLS) {
    const a = singleAnchor(canvasW, canvasH, boxW, boxH, rotation, cell);
    const d = (a.x - cx) ** 2 + (a.y - cy) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestCell = cell;
      bestAnchor = a;
    }
  }

  let snapX: number | null = null;
  let snapY: number | null = null;
  if (snap) {
    if (Math.abs(cx - bestAnchor.x) < canvasW * 0.006) {
      cx = bestAnchor.x;
      snapX = bestAnchor.x / canvasW;
    }
    if (Math.abs(cy - bestAnchor.y) < canvasH * 0.006) {
      cy = bestAnchor.y;
      snapY = bestAnchor.y / canvasH;
    }
  }

  const clampOffset = (v: number) => Math.min(OFFSET_RANGE.max, Math.max(OFFSET_RANGE.min, round2(v))) || 0;
  return {
    cell: bestCell,
    offsetX: clampOffset(((cx - bestAnchor.x) / canvasW) * 100),
    offsetY: clampOffset(((cy - bestAnchor.y) / canvasH) * 100),
    snapX,
    snapY,
  };
}

/** 鼠标滚轮缩放大小（steps > 0 放大，< 0 缩小），按比例缩放并保留细腻精度。 */
export function scaleSizeByWheel(current: number, unit: SizeUnit, steps: number): number {
  const range = SIZE_RANGE[unit];
  const factor = Math.pow(1.08, steps);
  const raw = current * factor;
  // 极小值时保证单格滚轮也有可感知变化
  const minStep = unit === "percent" ? 0.2 : 2;
  const moved = Math.abs(raw - current) < minStep ? current + Math.sign(steps) * minStep : raw;
  const clamped = Math.min(range.max, Math.max(range.min, moved));
  return unit === "percent" ? Math.round(clamped * 10) / 10 : Math.round(clamped);
}

/** Shift + 滚轮旋转角度（steps > 0 顺时针，< 0 逆时针），跨 ±180° 连续循环无硬边界。 */
export function rotateByWheel(currentDeg: number, steps: number): number {
  let next = currentDeg + steps * 5;
  while (next > ROTATION_RANGE.max) next -= 360;
  while (next < ROTATION_RANGE.min) next += 360;
  return Math.round(next * 10) / 10 || 0;
}

/** 平铺网格的水平与垂直视觉重复周期（占图片宽高的百分比）。垂直隔行错半格，完整周期为 2 格高。 */
export function tilePeriodPercent(canvasW: number, canvasH: number, boxW: number, boxH: number, spacingX: number, spacingY: number) {
  const unit = Math.max(boxW, boxH) / 100;
  const cellW = Math.max(1, boxW + spacingX * unit);
  const cellH = Math.max(1, boxH + spacingY * unit);
  return {
    periodX: (cellW / canvasW) * 100,
    periodY: ((2 * cellH) / canvasH) * 100,
  };
}

/**
 * 无限平铺拖拽时的周期折返：按视觉周期把任意远的拖拽偏移折返进 [-100, 100]（span = 200%），
 * 保持 0.01% 亚像素连续精度，视觉上完全无缝无边界墙。
 */
export function wrapTileOffset(value: number, periodPercent: number): number {
  if (!Number.isFinite(value)) return 0;
  const span = OFFSET_RANGE.max - OFFSET_RANGE.min;
  if (periodPercent > 0 && periodPercent <= span) {
    let v = value;
    while (v > OFFSET_RANGE.max) v -= periodPercent;
    while (v < OFFSET_RANGE.min) v += periodPercent;
    return round2(v);
  }
  return Math.min(OFFSET_RANGE.max, Math.max(OFFSET_RANGE.min, round2(value))) || 0;
}

export function tileGrid(canvasW: number, canvasH: number, boxW: number, boxH: number, spacingX: number, spacingY: number, offsetX: number, offsetY: number): TileLayout {
  const unit = Math.max(boxW, boxH) / 100;
  const cellW = Math.max(1, boxW + spacingX * unit);
  const cellH = Math.max(1, boxH + spacingY * unit);
  const mod = (v: number, m: number) => ((v % m) + m) % m;
  // 垂直按 2*cellH 取模，确保跨周期时奇偶行砖块错位完全连续无跳动
  const startX = mod((offsetX / 100) * canvasW, cellW) - 2 * cellW;
  const startY = mod((offsetY / 100) * canvasH, 2 * cellH) - 2 * cellH;
  return { cellW, cellH, startX, startY };
}

/**
 * 平铺：每格是水印框加上间隔，位移按图片尺寸的百分比平移整张网格（向右、向下为正）。
 * 两个方向的间隔都按水印较长的一边算：文字水印又宽又扁，按各自的边算的话行距会挤成一条条斜线。
 * 位移先对周期取模，网格平移多远都铺满整张图；四边各多铺两格，转过的水印也盖得到角落。
 */
export function tileCenters(canvasW: number, canvasH: number, boxW: number, boxH: number, spacingX: number, spacingY: number, offsetX: number, offsetY: number) {
  const { cellW, cellH, startX, startY } = tileGrid(canvasW, canvasH, boxW, boxH, spacingX, spacingY, offsetX, offsetY);
  const centers: { x: number; y: number }[] = [];
  let row = 0;
  for (let y = startY; y < canvasH + 2 * cellH; y += cellH, row++) {
    // 隔行错开半格（砖块式），斜着放时不会排成一条条竖线
    const shift = row % 2 ? cellW / 2 : 0;
    for (let x = startX + shift; x < canvasW + 2 * cellW; x += cellW) centers.push({ x, y });
  }
  return centers;
}

/**
 * 算出一张图上的全部水印。图片水印还没选图、文字为空时返回 null（什么都不画）。
 * markImage 是图片水印的原始宽高，没有时也返回 null。
 */
export function planWatermark(
  s: MarkSettings,
  image: { width: number; height: number },
  unit: SizeUnit,
  measure: Measure,
  markImage?: MarkImageInfo | null,
  opts?: { skipTileCenters?: boolean },
): DrawPlan | null {
  const rotation = (s.rotation * Math.PI) / 180;
  let content: DrawPlan["content"];
  let box: DrawPlan["box"];
  if (s.type === "image") {
    if (!s.markId || !markImage || markImage.width <= 0 || markImage.height <= 0) return null;
    box = resolveImageMarkSize(unit, s.size, image.width, markImage);
    content = { kind: "image", markId: s.markId, ...box };
  } else {
    if (!s.text.trim()) return null;
    const family = fontStack(s.font);
    const lines = s.text.split("\n");
    const fontSize = resolveFontSize(unit, s.size, image.width, measure(lines[0] || " ", fontCss(10, family)));
    const font = fontCss(fontSize, family);
    const layout = layoutText(lines, fontSize, (line) => measure(line, font));
    box = { width: layout.width, height: layout.height };
    content = { kind: "text", family, fontSize, color: s.color, lines: layout.lines };
  }
  if (s.position === "tile") {
    const tile = tileGrid(image.width, image.height, box.width, box.height, s.spacingX, s.spacingY, s.offsetX, s.offsetY);
    const centers = opts?.skipTileCenters ? [] : tileCenters(image.width, image.height, box.width, box.height, s.spacingX, s.spacingY, s.offsetX, s.offsetY);
    return { opacity: s.opacity, rotation, box, content, centers, tile };
  }
  const centers = [singleCenter(image.width, image.height, box.width, box.height, rotation, s.position, s.offsetX, s.offsetY)];
  return { opacity: s.opacity, rotation, box, content, centers };
}
