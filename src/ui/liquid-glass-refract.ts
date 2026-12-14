/**
 * 基于 Snell 折射定律 + 凸超椭圆倒角剖面生成 feDisplacementMap 位移图（data URL）。
 * 拆到按需动态模块：只在 Chromium 客户端水合后异步加载，不计入首页首屏 JS 预算。
 */
export function buildRefractionMap(width: number, height: number, radius: number): string | null {
  if (typeof document === "undefined" || width < 40 || height < 24) return null;
  const scaleDown = Math.max(1, Math.min(width, height) > 120 ? 3 : 2);
  const cw = Math.max(24, Math.round(width / scaleDown));
  const ch = Math.max(16, Math.round(height / scaleDown));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const img = ctx.createImageData(cw, ch);
  const data = img.data;
  const r = Math.min(radius, width / 2, height / 2) / scaleDown;
  const bezel = Math.min(24 / scaleDown, Math.min(cw, ch) * 0.34);
  const halfW = cw / 2;
  const halfH = ch / 2;
  const innerW = Math.max(0, halfW - r);
  const innerH = Math.max(0, halfH - r);

  const samples = 64;
  const lut = new Float32Array(samples + 1);
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    if (t <= 0.18) {
      // 最外侧 18% 渐进归零，防止 Chromium 滤镜采样越界造成四角暗斑
      const edge = t / 0.18;
      lut[i] = edge * edge * (3 - 2 * edge) * 0.45;
    } else {
      const u = (t - 0.18) / 0.82;
      lut[i] = Math.pow(1 - u, 1.8) * Math.sin((1 - u) * Math.PI * 0.5);
    }
  }

  for (let y = 0; y < ch; y++) {
    const py = y + 0.5 - halfH;
    const ay = Math.abs(py);
    for (let x = 0; x < cw; x++) {
      const px = x + 0.5 - halfW;
      const ax = Math.abs(px);
      const qx = ax - innerW;
      const qy = ay - innerH;

      let sd: number;
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy) || 1;
        sd = len - r;
        nx = (qx / len) * Math.sign(px);
        ny = (qy / len) * Math.sign(py);
      } else if (qx > qy) {
        sd = qx - r;
        nx = Math.sign(px);
      } else {
        sd = qy - r;
        ny = Math.sign(py);
      }

      const distIn = -sd;
      let rx = 128;
      let ry = 128;
      if (distIn > 0 && distIn < bezel) {
        const idx = Math.min(samples, Math.max(0, Math.round((distIn / bezel) * samples)));
        const mag = lut[idx]!;
        rx = Math.round(128 - nx * mag * 127);
        ry = Math.round(128 - ny * mag * 127);
      }

      const off = (y * cw + x) * 4;
      data[off] = rx;
      data[off + 1] = ry;
      data[off + 2] = 128;
      data[off + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
