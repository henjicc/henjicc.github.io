import { describe, expect, it } from "vitest";
import {
  matchAnchorFromCenter,
  planWatermark,
  resolveFontSize,
  resolveImageMarkSize,
  rotateByWheel,
  scaleSizeByWheel,
  singleCenter,
  tileCenters,
  tilePeriodPercent,
  wrapTileOffset,
  type Measure,
} from "./plan";
import { FACTORY_MARK, applyPosition, type MarkSettings } from "./settings";

// 假的量宽：每个字符宽度等于字号的 0.5 倍（字号从 CSS 字体串里取）
const measure: Measure = (text, font) => text.length * 0.5 * Number(/^([\d.]+)px/.exec(font)![1]);
const image = { width: 1000, height: 500 };
const base: MarkSettings = { ...FACTORY_MARK, text: "ABCD" };

describe("字号", () => {
  it("百分比：第一行宽度等于图宽的指定比例", () => {
    // 10px 时宽 20，图宽 1000、10% → 第一行要 100 宽 → 字号 50
    expect(resolveFontSize("percent", 10, 1000, 20)).toBe(50);
  });
  it("太小时不低于 8px，像素模式夹在范围内", () => {
    expect(resolveFontSize("percent", 1, 100, 200)).toBe(8);
    expect(resolveFontSize("px", 2, 1000, 20)).toBe(8);
    expect(resolveFontSize("px", 5000, 1000, 20)).toBe(800);
  });
  it("图片水印保持宽高比", () => {
    expect(resolveImageMarkSize("percent", 20, 1000, { width: 400, height: 100 })).toEqual({ width: 200, height: 50 });
    expect(resolveImageMarkSize("px", 300, 1000, { width: 400, height: 200 })).toEqual({ width: 300, height: 150 });
  });
});

describe("单个水印的位置", () => {
  // 1000 × 500 的图，安全边距是短边的 3%：15
  it("居中格偏移 0 在正中；角上的格子离边留出安全边距", () => {
    expect(singleCenter(1000, 500, 100, 50, 0, "center", 0, 0)).toEqual({ x: 500, y: 250 });
    expect(singleCenter(1000, 500, 100, 50, 0, "top-left", 0, 0)).toEqual({ x: 65, y: 40 });
    expect(singleCenter(1000, 500, 100, 50, 0, "bottom-right", 0, 0)).toEqual({ x: 935, y: 460 });
    expect(singleCenter(1000, 500, 100, 50, 0, "bottom-center", 0, 0)).toEqual({ x: 500, y: 460 });
  });
  it("偏移按图片宽高的百分比，向右、向下为正", () => {
    expect(singleCenter(1000, 500, 100, 50, 0, "center", 10, 10)).toEqual({ x: 600, y: 300 });
    expect(singleCenter(1000, 500, 100, 50, 0, "top-left", 5, 2)).toEqual({ x: 115, y: 50 });
  });
  it("偏移再大也整个留在图里", () => {
    expect(singleCenter(1000, 500, 100, 50, 0, "bottom-right", 100, 100)).toEqual({ x: 950, y: 475 });
    expect(singleCenter(1000, 500, 100, 50, 0, "top-left", -100, -100)).toEqual({ x: 50, y: 25 });
  });
  it("旋转后按外接框留边距", () => {
    const c = singleCenter(1000, 500, 100, 100, Math.PI / 4, "middle-right", 0, 0);
    const half = (100 * Math.SQRT2) / 2;
    expect(c.x).toBeCloseTo(1000 - 15 - half);
  });
  it("水印比图还大时放正中", () => {
    expect(singleCenter(100, 100, 300, 20, 0, "middle-right", 0, 0).x).toBe(50);
  });
});

describe("平铺", () => {
  it("铺满整张图，四周多出余量", () => {
    const centers = tileCenters(1000, 500, 100, 50, 100, 100, 0, 0);
    const xs = centers.map((c) => c.x);
    const ys = centers.map((c) => c.y);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(1000);
    expect(Math.min(...ys)).toBeLessThan(0);
    expect(Math.max(...ys)).toBeGreaterThan(500);
  });
  it("间隔按水印较长边的百分比：100% 时横向格子是水印的两倍，纵向也加同样的间隔", () => {
    const centers = tileCenters(1000, 500, 100, 50, 100, 100, 0, 0);
    const row = centers.filter((c) => c.y === centers[0]!.y).map((c) => c.x);
    expect(row[1]! - row[0]!).toBe(200);
    const ys = [...new Set(centers.map((c) => c.y))];
    expect(ys[1]! - ys[0]!).toBe(150);
  });
  it("隔行错开半格", () => {
    const centers = tileCenters(1000, 500, 100, 50, 100, 100, 0, 0);
    const ys = [...new Set(centers.map((c) => c.y))];
    const firstX = (y: number) => centers.find((c) => c.y === y)!.x;
    expect(firstX(ys[1]!) - firstX(ys[0]!)).toBe(100);
  });
  it("向下为正：位移让网格往下挪", () => {
    const at = (offsetY: number) => Math.min(...tileCenters(1000, 500, 100, 50, 100, 100, 0, offsetY).map((c) => c.y).filter((y) => y >= 0));
    expect(at(10)).toBeCloseTo(at(0) + 50);
  });
  it("位移再大也不会留出空白", () => {
    for (const offset of [-100, -37, 0, 55, 100]) {
      const xs = tileCenters(1000, 500, 100, 50, 50, 50, offset, offset).map((c) => c.x);
      expect(Math.min(...xs)).toBeLessThanOrEqual(0);
      expect(Math.max(...xs)).toBeGreaterThanOrEqual(1000);
    }
  });
});

describe("绘制方案", () => {
  it("文字：多行按行高 1.2 排开，每行水平居中", () => {
    const plan = planWatermark({ ...base, text: "AB\nABCD" }, image, "px", measure)!;
    expect(plan.content.kind).toBe("text");
    if (plan.content.kind !== "text") return;
    expect(plan.content.fontSize).toBe(10);
    expect(plan.content.lines).toEqual([
      { text: "AB", dx: -5, dy: -6 },
      { text: "ABCD", dx: -10, dy: 6 },
    ]);
    expect(plan.box).toEqual({ width: 20, height: 24 });
    expect(plan.centers).toEqual([{ x: 500, y: 250 }]);
  });
  it("空文字、没选图片时不画", () => {
    expect(planWatermark({ ...base, text: "  " }, image, "percent", measure)).toBeNull();
    expect(planWatermark({ ...base, type: "image", markId: "m" }, image, "percent", measure, null)).toBeNull();
  });
  it("图片水印用图片宽高", () => {
    const plan = planWatermark({ ...base, type: "image", markId: "m", size: 10 }, image, "percent", measure, { width: 200, height: 100 })!;
    expect(plan.content).toEqual({ kind: "image", markId: "m", width: 100, height: 50 });
  });
  it("同一套设置在不同分辨率下按比例缩放（预览和导出一致）", () => {
    const s = applyPosition({ ...base, size: 20 }, "bottom-right");
    const big = planWatermark(s, { width: 4000, height: 2000 }, "percent", measure)!;
    const small = planWatermark(s, { width: 1000, height: 500 }, "percent", measure)!;
    expect(big.box.width / 4).toBeCloseTo(small.box.width);
    expect(big.centers[0]!.x / 4).toBeCloseTo(small.centers[0]!.x);
    expect(big.centers[0]!.y / 4).toBeCloseTo(small.centers[0]!.y);
  });
});

describe("画布直拖反算、无限平铺折返与滚轮缩放旋转", () => {
  it("拖到靠近左上或右下时自动匹配对应九宫格，并保持亚像素精度还原回拖拽坐标", () => {
    const m = matchAnchorFromCenter(1000, 500, 100, 50, 0, 146.3, 71.7, false);
    expect(m.cell).toBe("top-left");
    const restored = singleCenter(1000, 500, 100, 50, 0, m.cell, m.offsetX, m.offsetY);
    expect(restored.x).toBeCloseTo(146.3, 1);
    expect(restored.y).toBeCloseTo(71.7, 1);
  });
  it("拖到非常接近正中时触发轻度磁性吸附，偏移归零；稍离开时不强行拉扯", () => {
    const snapped = matchAnchorFromCenter(1000, 500, 100, 50, 0, 504, 252, true);
    expect(snapped.cell).toBe("center");
    expect(snapped.offsetX).toBe(0);
    expect(snapped.offsetY).toBe(0);
    expect(snapped.snapX).toBeCloseTo(0.5);
    expect(snapped.snapY).toBeCloseTo(0.5);
    const free = matchAnchorFromCenter(1000, 500, 100, 50, 0, 510, 260, true);
    expect(free.snapX).toBeNull();
    expect(free.snapY).toBeNull();
  });
  it("平铺无限偏移超出 ±100% 时按视觉周期折返（含 >100% 大周期），网格位置完全连续", () => {
    const { periodX, periodY } = tilePeriodPercent(1000, 500, 100, 50, 100, 100);
    const wrappedX = wrapTileOffset(135.42, periodX);
    const wrappedY = wrapTileOffset(-145.18, periodY);
    expect(wrappedX).toBeGreaterThanOrEqual(-100);
    expect(wrappedX).toBeLessThanOrEqual(100);
    expect(wrappedY).toBeGreaterThanOrEqual(-100);
    expect(wrappedY).toBeLessThanOrEqual(100);
    const wrappedCenters = tileCenters(1000, 500, 100, 50, 100, 100, wrappedX, wrappedY);
    const rawCenters = tileCenters(1000, 500, 100, 50, 100, 100, 135.42, -145.18);
    expect(wrappedCenters).toHaveLength(rawCenters.length);
    for (let i = 0; i < rawCenters.length; i++) {
      expect(wrappedCenters[i]!.x).toBeCloseTo(rawCenters[i]!.x, 6);
      expect(wrappedCenters[i]!.y).toBeCloseTo(rawCenters[i]!.y, 6);
    }
    // 周期为 120%（>100% 且 <=200%）时照样无缝折返不撞墙
    expect(wrapTileOffset(115, 120)).toBeCloseTo(-5, 2);
  });
  it("GPU 快速路径传 skipTileCenters 时不生成 centers 数组但保留 tile 周期参数", () => {
    const plan = planWatermark({ ...base, position: "tile" }, image, "percent", measure, null, { skipTileCenters: true })!;
    expect(plan.tile).toBeDefined();
    expect(plan.centers).toEqual([]);
  });
  it("滚轮缩放按比例平稳增减，Shift + 滚轮旋转跨 ±180° 连续循环", () => {
    expect(scaleSizeByWheel(10, "percent", 1)).toBeGreaterThan(10);
    expect(scaleSizeByWheel(10, "percent", -1)).toBeLessThan(10);
    expect(scaleSizeByWheel(1, "percent", 1)).toBeGreaterThan(1);
    expect(scaleSizeByWheel(100, "percent", 5)).toBe(100);
    expect(scaleSizeByWheel(40, "px", 1)).toBeGreaterThan(40);
    expect(rotateByWheel(178, 1)).toBe(-177);
    expect(rotateByWheel(-178, -1)).toBe(177);
  });
});
