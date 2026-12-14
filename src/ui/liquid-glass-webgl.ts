/**
 * WebGL1 液态玻璃渲染器（参考 MIT 开源项目 ybouane/liquidglass 的双凸折射、色散、菲涅尔与多光源高光着色器，
 * 针对首页单背景图场景去掉 html-to-image 整页光栅化，直接按 object-fit:cover + 首屏遮罩梯度裁剪背景，
 * 并将圆角 SDF 升级为苹果连续曲率超椭圆 Squircle，同时叠加 6 轮可分离 9-tap 高斯背景模糊）。
 *
 * 静止时 0% GPU 占用：仅在图片就绪、窗口尺寸变化或悬停过渡期间渲染，过渡结束后自动停止帧循环。
 */

const VS_QUAD = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FS_BLUR = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 s  = texture2D(u_tex, v_uv) * 0.227027;
  s += texture2D(u_tex, v_uv + u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv - u_dir * 1.0) * 0.194594;
  s += texture2D(u_tex, v_uv + u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv - u_dir * 2.0) * 0.121622;
  s += texture2D(u_tex, v_uv + u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv - u_dir * 3.0) * 0.054054;
  s += texture2D(u_tex, v_uv + u_dir * 4.0) * 0.016216;
  s += texture2D(u_tex, v_uv - u_dir * 4.0) * 0.016216;
  gl_FragColor = s;
}`;

const VS_GLASS = `
attribute vec2 a_pos;
uniform vec2 u_size;
uniform float u_shadowPad;
uniform float u_samplePad;
varying vec2 v_localPx;
varying vec2 v_uv;
void main() {
  vec2 canvasSize = u_size + vec2(u_shadowPad * 2.0);
  vec2 sampleSize = u_size + vec2(u_samplePad * 2.0);
  v_localPx = a_pos * (canvasSize * 0.5);
  // a_pos ∈ [-1, 1] -> 映射到带采样余量的背景纹理 UV（中心对齐，防止边沿折射采样越界）
  vec2 uvScale = canvasSize / sampleSize;
  v_uv = a_pos * 0.5 * uvScale + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FS_GLASS = `
precision highp float;

uniform sampler2D u_bgTex;
uniform sampler2D u_blurTex;
uniform vec2 u_size;
uniform vec2 u_sampleSize;
uniform float u_radius;
uniform float u_zRadius;
uniform float u_refract;
uniform float u_chroma;
uniform float u_edgeHL;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_sat;
uniform float u_brightness;
uniform float u_shadowAlpha;
uniform float u_shadowSpread;
uniform float u_shadowOffY;

varying vec2 v_localPx;
varying vec2 v_uv;

// 苹果连续曲率超椭圆（Squircle）有向距离场：L_n 范数 (n=2.85) 消除直边与圆弧衔接处的曲率突变
float squircleSDF(vec2 p, vec2 b, float r) {
  float sr = min(r * 1.24, min(b.x, b.y));
  vec2 q = abs(p) - b + vec2(sr);
  vec2 m = max(q, vec2(0.0));
  float n = 2.85;
  float lp = pow(pow(m.x, n) + pow(m.y, n), 1.0 / n);
  return min(max(q.x, q.y), 0.0) + lp - sr;
}

// 双凸玻璃倒角高度场（与 ybouane/liquidglass 一致）
float bevelHeight(float d, float zR) {
  if (d <= 0.0) return 0.0;
  if (d >= zR) return zR;
  return sqrt(d * (2.0 * zR - d));
}

void main() {
  vec2 half_ = u_size * 0.5;
  float r = min(u_radius, min(half_.x, half_.y));
  float sdf = squircleSDF(v_localPx, half_, r);

  // 外阴影（接触阴影 + 柔和环境阴影）
  if (sdf > 0.0) {
    // WebGL 坐标系 +Y 向上，阴影向下偏移需将采样点上移 (+u_shadowOffY)
    float sdfShadow = squircleSDF(v_localPx + vec2(0.0, u_shadowOffY), half_, r);
    float d = max(sdfShadow - 0.8, 0.0);
    float spread = max(u_shadowSpread, 1.0);
    float falloff = 1.0 / (spread * spread);
    float outerShadow = exp(-d * d * falloff) * 0.65;
    float contactShadow = exp(-d * 0.08 / max(spread * 0.04, 0.01)) * 0.35;
    float shadow = (outerShadow + contactShadow) * u_shadowAlpha;
    gl_FragColor = vec4(0.0, 0.0, 0.0, shadow);
    return;
  }

  // 抗锯齿外轮廓蒙版
  float mask = 1.0 - smoothstep(-1.25, 0.35, sdf);
  float maxD = min(half_.x, half_.y);
  float inside = -sdf;
  float edge = smoothstep(maxD * 0.42, 0.0, inside);

  // 通过有限差分求连续曲率倒角表面法线
  float zR = min(u_zRadius, maxD);
  float e = 1.75;
  float hC = bevelHeight(inside, zR);
  float hR = bevelHeight(-squircleSDF(v_localPx + vec2(e, 0.0), half_, r), zR);
  float hL = bevelHeight(-squircleSDF(v_localPx - vec2(e, 0.0), half_, r), zR);
  float hU = bevelHeight(-squircleSDF(v_localPx + vec2(0.0, e), half_, r), zR);
  float hD = bevelHeight(-squircleSDF(v_localPx - vec2(0.0, e), half_, r), zR);
  vec2 hGrad = vec2(hR - hL, hU - hD) / (2.0 * e);
  vec3 N = normalize(vec3(-hGrad, 1.0));

  float depth = smoothstep(0.0, zR, inside);

  // 双凸面物理折射（入射 + 出射 + 厚度透射）
  vec2 pxToUV = vec2(1.0, 1.0) / u_sampleSize;
  float ior = 1.5;
  float refrPow = 1.0 - 1.0 / ior;
  float thickNorm = (hC * 2.0) / max(zR * 2.0, 1.0);
  vec2 exitRefr = hGrad * refrPow;
  vec2 entryRefr = hGrad * refrPow;
  vec2 throughRefr = entryRefr * thickNorm * 0.5;
  vec2 refrPx = (exitRefr + entryRefr + throughRefr) * u_refract * 28.0;
  vec2 centerDir = -v_localPx / max(half_, vec2(1.0));
  refrPx += centerDir * u_refract * 3.5 * depth;
  vec2 refr = refrPx * pxToUV;

  // 边缘轻微物理色散
  float caS = u_chroma * 16.0 * (edge * 0.75 + 0.25) * 1.8;
  vec2 caD = N.xy * caS * pxToUV;
  vec2 base = clamp(v_uv + refr, vec2(0.002), vec2(0.998));

  vec3 sharp = vec3(
    texture2D(u_bgTex, clamp(base + caD, vec2(0.002), vec2(0.998))).r,
    texture2D(u_bgTex, base).g,
    texture2D(u_bgTex, clamp(base - caD, vec2(0.002), vec2(0.998))).b
  );
  vec3 blur = vec3(
    texture2D(u_blurTex, clamp(base + caD, vec2(0.002), vec2(0.998))).r,
    texture2D(u_blurTex, base).g,
    texture2D(u_blurTex, clamp(base - caD, vec2(0.002), vec2(0.998))).b
  );

  // 中央保留柔和磨砂背景模糊，曲面边缘略向清晰折射过渡，体现液态玻璃立体厚度
  float edgeMix = 1.0 - edge * 0.26;
  vec3 col = mix(sharp, blur, edgeMix);

  // 纯白通透提亮 + 轻微饱和度保留（无灰蓝偏色）
  col *= 1.0 + u_brightness;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, 1.0 + u_sat);
  col += vec3(0.065) * (0.65 + 0.35 * depth);

  // 菲涅尔掠射反射
  float fres = pow(1.0 - abs(N.z), 3.6) * u_fresnel;

  // 多光源 Blinn-Phong 玻璃曲面高光
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(0.35, 0.72, 1.0));
  vec3 H1 = normalize(L1 + V);
  float sp1 = pow(max(dot(N, H1), 0.0), 84.0);
  vec3 L2 = normalize(vec3(-0.32, -0.5, 1.0));
  vec3 H2 = normalize(L2 + V);
  float sp2 = pow(max(dot(N, H2), 0.0), 48.0) * 0.28;
  vec3 L4 = normalize(vec3(0.0, 0.92, 0.38));
  vec3 H4 = normalize(L4 + V);
  float sp4 = pow(max(dot(N, H4), 0.0), 110.0) * 0.55;
  float totalSpec = (sp1 + sp2 + sp4) * u_spec;

  // 顶部偏重的 1.25px 玻璃内描边（顺着连续曲率外轮廓完整环绕）
  float borderWidth = 1.25;
  float innerStroke = smoothstep(-borderWidth - 0.9, -borderWidth, sdf)
                    * (1.0 - smoothstep(-0.9, 0.0, sdf));
  // v_localPx.y 在 WebGL 坐标下向上为正
  float topBias = 0.5 + 0.5 * (v_localPx.y / max(half_.y, 1.0));
  innerStroke *= (0.42 + 0.58 * topBias);

  float rim = edge * u_edgeHL * 0.16;
  float innerGlow = smoothstep(5.0, 0.0, inside) * u_edgeHL * 0.14;
  float envRefl = (N.y * 0.5 + 0.5) * fres * 0.10;

  vec3 fin = col;
  fin += vec3(totalSpec);
  fin += vec3(rim + innerGlow);
  fin += vec3(innerStroke * (0.28 + u_edgeHL * 0.65));
  fin += vec3(envRefl);
  fin = mix(fin, vec3(1.0), fres * 0.24);

  gl_FragColor = vec4(fin, mask);
}`;

export const GLASS_SHADOW_PAD = 24;
const SAMPLE_PAD = 44;
const BLUR_ITERATIONS = 6;

interface FBO {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error("Failed to create shader");
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? "shader compile error";
    gl.deleteShader(s);
    throw new Error(log);
  }
  return s;
}

function linkProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  if (!p) throw new Error("Failed to create program");
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) ?? "program link error";
    gl.deleteProgram(p);
    throw new Error(log);
  }
  return p;
}

function createFBO(gl: WebGLRenderingContext, w: number, h: number): FBO {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, w, h };
}

/** 计算与 CSS object-fit: cover; object-position: 50% 28% 完全一致的源图绘制区域 */
function coverRect(natW: number, natH: number, boxW: number, boxH: number, posX = 0.5, posY = 0.28) {
  const scale = Math.max(boxW / natW, boxH / natH);
  const drawW = natW * scale;
  const drawH = natH * scale;
  const dx = (boxW - drawW) * posX;
  const dy = (boxH - drawH) * posY;
  return { dx, dy, drawW, drawH };
}

export class HeroLiquidGlassEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderingContext;
  private readonly blurP: WebGLProgram;
  private readonly glassP: WebGLProgram;
  private readonly quadBuf: WebGLBuffer;
  private readonly cropCanvas: HTMLCanvasElement;
  private readonly cropCtx: CanvasRenderingContext2D;
  private bgTex: WebGLTexture | null = null;
  private blurA: FBO | null = null;
  private blurB: FBO | null = null;
  private blurW = 0;
  private blurH = 0;
  private lastSampleW = 0;
  private lastSampleH = 0;
  private lastPanelW = 0;
  private lastPanelH = 0;
  private lastDpr = 1;
  private lastRadius = 24;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("WebGL unavailable");
    this.gl = gl;
    this.blurP = linkProgram(gl, VS_QUAD, FS_BLUR);
    this.glassP = linkProgram(gl, VS_GLASS, FS_GLASS);
    this.quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.cropCanvas = document.createElement("canvas");
    this.cropCtx = this.cropCanvas.getContext("2d")!;
  }

  private ensureBlurFBOs(w: number, h: number) {
    if (this.blurA && this.blurB && this.blurW === w && this.blurH === h) return;
    const gl = this.gl;
    if (this.blurA) {
      gl.deleteFramebuffer(this.blurA.fbo);
      gl.deleteTexture(this.blurA.tex);
    }
    if (this.blurB) {
      gl.deleteFramebuffer(this.blurB.fbo);
      gl.deleteTexture(this.blurB.tex);
    }
    this.blurA = createFBO(gl, w, h);
    this.blurB = createFBO(gl, w, h);
    this.blurW = w;
    this.blurH = h;
  }

  /** 裁剪首屏背景图 + 遮罩层上传至 WebGL 并完成 6 轮高斯模糊，最后输出液态玻璃帧。 */
  updateScene(
    heroEl: HTMLElement,
    panelEl: HTMLElement,
    img: HTMLImageElement,
    radius: number,
    hover = 0,
  ): boolean {
    if (this.destroyed || !img.complete || img.naturalWidth === 0) return false;
    const heroRect = heroEl.getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();
    if (heroRect.width < 10 || panelRect.width < 20 || panelRect.height < 20) return false;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const panelW = panelRect.width;
    const panelH = panelRect.height;
    const sampleCssW = panelW + SAMPLE_PAD * 2;
    const sampleCssH = panelH + SAMPLE_PAD * 2;
    const sampleW = Math.max(16, Math.round(sampleCssW * dpr));
    const sampleH = Math.max(16, Math.round(sampleCssH * dpr));

    this.cropCanvas.width = sampleW;
    this.cropCanvas.height = sampleH;
    const ctx = this.cropCtx;
    ctx.save();
    ctx.scale(dpr, dpr);

    // 面板左上角在 hero 内的相对坐标，再外扩 SAMPLE_PAD 供折射与模糊采样
    const ox = panelRect.left - heroRect.left - SAMPLE_PAD;
    const oy = panelRect.top - heroRect.top - SAMPLE_PAD;
    ctx.translate(-ox, -oy);

    // 1. 与 HeroBackdrop 一致的纯黑灰底色
    const baseGrad = ctx.createLinearGradient(0, 0, 0, heroRect.height);
    baseGrad.addColorStop(0, "#1d2022");
    baseGrad.addColorStop(0.48, "#111214");
    baseGrad.addColorStop(1, "#090909");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(ox, oy, sampleCssW, sampleCssH);

    // 2. 与 object-cover object-[center_28%] 一致的 BG01.jpg 背景
    const { dx, dy, drawW, drawH } = coverRect(img.naturalWidth, img.naturalHeight, heroRect.width, heroRect.height, 0.5, 0.28);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    // 3. 与 HomePage 首屏遮罩完全一致的中性黑渐变层
    const veil = ctx.createLinearGradient(0, 0, 0, heroRect.height);
    veil.addColorStop(0, "rgba(9,9,9,0.16)");
    veil.addColorStop(0.48, "rgba(9,9,9,0.26)");
    veil.addColorStop(0.78, "rgba(9,9,9,0.52)");
    veil.addColorStop(0.93, "rgba(9,9,9,0.88)");
    veil.addColorStop(1, "#090909");
    ctx.fillStyle = veil;
    ctx.fillRect(ox, oy, sampleCssW, sampleCssH);
    ctx.restore();

    const gl = this.gl;
    if (!this.bgTex) {
      this.bgTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.cropCanvas);

    // 半分辨率 6 轮可分离 9-tap 高斯模糊（ybouane/liquidglass 架构，blurAmount = 0.34）
    const bw = Math.max(16, Math.round(sampleW * 0.5));
    const bh = Math.max(16, Math.round(sampleH * 0.5));
    this.ensureBlurFBOs(bw, bh);

    gl.useProgram(this.blurP);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const blurPos = gl.getAttribLocation(this.blurP, "a_pos");
    gl.enableVertexAttribArray(blurPos);
    gl.vertexAttribPointer(blurPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(gl.getUniformLocation(this.blurP, "u_tex"), 0);
    const uDir = gl.getUniformLocation(this.blurP, "u_dir");
    gl.viewport(0, 0, bw, bh);

    const blurAmount = 0.34;
    let srcTex = this.bgTex;
    for (let i = 0; i < BLUR_ITERATIONS; i++) {
      const step = (1 + i * 0.85) * blurAmount * 2.2;
      // 水平 Pass -> blurA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurA!.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform2f(uDir, step / bw, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 垂直 Pass -> blurB
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurB!.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.blurA!.tex);
      gl.uniform2f(uDir, 0, step / bh);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      srcTex = this.blurB!.tex;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const canvasW = Math.round((panelW + GLASS_SHADOW_PAD * 2) * dpr);
    const canvasH = Math.round((panelH + GLASS_SHADOW_PAD * 2) * dpr);
    if (this.canvas.width !== canvasW || this.canvas.height !== canvasH) {
      this.canvas.width = canvasW;
      this.canvas.height = canvasH;
    }

    this.lastSampleW = sampleCssW;
    this.lastSampleH = sampleCssH;
    this.lastPanelW = panelW;
    this.lastPanelH = panelH;
    this.lastDpr = dpr;
    this.lastRadius = radius;

    this.drawGlass(hover);
    return true;
  }

  /** 仅重绘玻璃片元着色器（悬停亮度/高光过渡时无需重新裁剪或重算模糊）。 */
  drawGlass(hover = 0) {
    if (this.destroyed || !this.bgTex || !this.blurB) return;
    const gl = this.gl;
    const dpr = this.lastDpr;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.glassP);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const pos = gl.getAttribLocation(this.glassP, "a_pos");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.bgTex);
    gl.uniform1i(gl.getUniformLocation(this.glassP, "u_bgTex"), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.blurB.tex);
    gl.uniform1i(gl.getUniformLocation(this.glassP, "u_blurTex"), 1);

    gl.uniform2f(gl.getUniformLocation(this.glassP, "u_size"), this.lastPanelW * dpr, this.lastPanelH * dpr);
    gl.uniform2f(gl.getUniformLocation(this.glassP, "u_sampleSize"), this.lastSampleW * dpr, this.lastSampleH * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_shadowPad"), GLASS_SHADOW_PAD * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_samplePad"), SAMPLE_PAD * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_radius"), this.lastRadius * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_zRadius"), 26 * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_refract"), 0.72);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_chroma"), 0.055);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_edgeHL"), 0.24 + hover * 0.08);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_spec"), 0.22 + hover * 0.1);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_fresnel"), 1.0);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_sat"), 0.16);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_brightness"), 0.14 + hover * 0.08);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_shadowAlpha"), 0.34);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_shadowSpread"), 14 * dpr);
    gl.uniform1f(gl.getUniformLocation(this.glassP, "u_shadowOffY"), 4 * dpr);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy() {
    this.destroyed = true;
    const gl = this.gl;
    if (this.bgTex) gl.deleteTexture(this.bgTex);
    if (this.blurA) {
      gl.deleteFramebuffer(this.blurA.fbo);
      gl.deleteTexture(this.blurA.tex);
    }
    if (this.blurB) {
      gl.deleteFramebuffer(this.blurB.fbo);
      gl.deleteTexture(this.blurB.tex);
    }
    gl.deleteBuffer(this.quadBuf);
    gl.deleteProgram(this.blurP);
    gl.deleteProgram(this.glassP);
  }
}
