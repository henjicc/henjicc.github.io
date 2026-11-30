// WebGPU 水印合成管线：单次光栅化水印图元上传 GPU，片元着色器并行完成旋转、无限平铺与透明度合成。
// 不支持 WebGPU、纹理超限或设备丢失时返回 false，调用方无感回退到 Canvas 2D（drawWatermarked）。
import { fontCss, type DrawPlan } from "./logic/plan";

// 轻量 WebGPU 最小类型声明（不引入额外 @webgpu/types 依赖）
type GpuLike = {
  requestAdapter(): Promise<GpuAdapterLike | null>;
  getPreferredCanvasFormat(): string;
};
type GpuAdapterLike = { requestDevice(): Promise<GpuDeviceLike> };
type GpuDeviceLike = {
  limits: { maxTextureDimension2D: number };
  lost: Promise<unknown>;
  createShaderModule(desc: { code: string }): unknown;
  createRenderPipeline(desc: unknown): unknown;
  createSampler(desc: unknown): unknown;
  createBuffer(desc: { size: number; usage: number }): GpuBufferLike;
  createTexture(desc: { size: [number, number]; format: string; usage: number }): GpuTextureLike;
  createBindGroup(desc: unknown): unknown;
  createCommandEncoder(): GpuEncoderLike;
  queue: {
    writeBuffer(buf: GpuBufferLike, offset: number, data: ArrayBufferView): void;
    copyExternalImageToTexture(src: { source: CanvasImageSource }, dst: { texture: GpuTextureLike }, size: [number, number]): void;
    submit(cmds: unknown[]): void;
  };
};
type GpuBufferLike = { destroy(): void };
type GpuTextureLike = { createView(): unknown; destroy(): void; width: number; height: number };
type GpuEncoderLike = {
  beginRenderPass(desc: unknown): {
    setPipeline(p: unknown): void;
    setBindGroup(i: number, g: unknown): void;
    draw(count: number): void;
    end(): void;
  };
  finish(): unknown;
};
type GpuCanvasContextLike = {
  configure(desc: { device: GpuDeviceLike; format: string; alphaMode: string }): void;
  getCurrentTexture(): GpuTextureLike;
};

const WGSL = /* wgsl */ `
struct Uniforms {
  outSize: vec2f,
  boxSize: vec2f,
  singleCenter: vec2f,
  tileCell: vec2f,
  tileStart: vec2f,
  invScale: f32,
  rotation: f32,
  opacity: f32,
  flags: u32, // bit 0: isTile, bit 1: opaqueWhiteBg
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var linSampler: sampler;
@group(0) @binding(2) var srcTex: texture_2d<f32>;
@group(0) @binding(3) var stampTex: texture_2d<f32>;

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) idx: u32) -> VsOut {
  var verts = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  let p = verts[idx];
  var out: VsOut;
  out.pos = vec4f(p, 0.0, 1.0);
  out.uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

fn sampleStamp(delta: vec2f, cosR: f32, sinR: f32) -> vec4f {
  // 逆旋转回水印局部坐标
  let lx = delta.x * cosR + delta.y * sinR;
  let ly = -delta.x * sinR + delta.y * cosR;
  let suv = vec2f(lx / u.boxSize.x + 0.5, ly / u.boxSize.y + 0.5);
  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) {
    return vec4f(0.0);
  }
  return textureSampleLevel(stampTex, linSampler, suv, 0.0);
}

fn blendOver(dst: vec4f, src: vec4f) -> vec4f {
  let sa = src.a;
  let outA = sa + dst.a * (1.0 - sa);
  if (outA <= 0.0001) { return vec4f(0.0); }
  let rgb = (src.rgb * sa + dst.rgb * dst.a * (1.0 - sa)) / outA;
  return vec4f(rgb, outA);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  var base = textureSampleLevel(srcTex, linSampler, in.uv, 0.0);
  if ((u.flags & 2u) != 0u) {
    base = vec4f(base.rgb * base.a + vec3f(1.0) * (1.0 - base.a), 1.0);
  }
  let p = in.uv * u.outSize * u.invScale;
  let cosR = cos(u.rotation);
  let sinR = sin(u.rotation);

  if ((u.flags & 1u) == 0u) {
    let s = sampleStamp(p - u.singleCenter, cosR, sinR);
    return blendOver(base, vec4f(s.rgb, s.a * u.opacity));
  }

  // 砖块错行无限平铺：遍历附近 3×3 邻格，确保大角度旋转的长文字在格界处也绝不裁切
  let baseRow = floor((p.y - u.tileStart.y) / u.tileCell.y);
  var color = base;
  for (var dr: i32 = -1; dr <= 1; dr++) {
    let row = baseRow + f32(dr);
    let cy = u.tileStart.y + row * u.tileCell.y;
    let odd = abs(row - floor(row * 0.5) * 2.0) > 0.5;
    let shift = select(0.0, u.tileCell.x * 0.5, odd);
    let baseCol = floor((p.x - u.tileStart.x - shift) / u.tileCell.x);
    for (var dc: i32 = -1; dc <= 1; dc++) {
      let col = baseCol + f32(dc);
      let cx = u.tileStart.x + shift + col * u.tileCell.x;
      let s = sampleStamp(p - vec2f(cx, cy), cosR, sinR);
      if (s.a > 0.001) {
        color = blendOver(color, vec4f(s.rgb, s.a * u.opacity));
      }
    }
  }
  return color;
}
`;

type GpuState = {
  device: GpuDeviceLike;
  format: string;
  pipeline: unknown;
  sampler: unknown;
  uniformBuffer: GpuBufferLike;
  canvas: HTMLCanvasElement;
  ctx: GpuCanvasContextLike;
  stampKey: string;
  stampTex: GpuTextureLike | null;
  sourceRef: CanvasImageSource | null;
  sourceW: number;
  sourceH: number;
  sourceTex: GpuTextureLike | null;
};

let statePromise: Promise<GpuState | null> | null = null;

async function initGpu(): Promise<GpuState | null> {
  if (typeof navigator === "undefined" || typeof document === "undefined") return null;
  const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu;
  if (!gpu) return null;
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return null;
    const device = await adapter.requestDevice();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("webgpu") as GpuCanvasContextLike | null;
    if (!ctx) return null;
    const format = gpu.getPreferredCanvasFormat();
    const shader = device.createShaderModule({ code: WGSL });
    const pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vs" },
      fragment: { module: shader, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    // 16 × 4 bytes = 64 bytes 对齐
    const uniformBuffer = device.createBuffer({ size: 64, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
    const st: GpuState = {
      device,
      format,
      pipeline,
      sampler,
      uniformBuffer,
      canvas,
      ctx,
      stampKey: "",
      stampTex: null,
      sourceRef: null,
      sourceW: 0,
      sourceH: 0,
      sourceTex: null,
    };
    void device.lost.then(() => {
      st.stampTex?.destroy();
      st.sourceTex?.destroy();
      statePromise = null;
    });
    return st;
  } catch {
    return null;
  }
}

function getGpu(): Promise<GpuState | null> {
  statePromise ??= initGpu();
  return statePromise;
}

export async function isWebGpuAvailable(): Promise<boolean> {
  return (await getGpu()) !== null;
}

function sourceSize(src: CanvasImageSource): [number, number] {
  if (src instanceof HTMLImageElement) return [src.naturalWidth || src.width, src.naturalHeight || src.height];
  if (src instanceof HTMLCanvasElement || src instanceof ImageBitmap || src instanceof OffscreenCanvas) return [src.width, src.height];
  return [0, 0];
}

function rasterizeStamp(plan: DrawPlan, scale: number, markImage: CanvasImageSource | null, maxDim: number): HTMLCanvasElement | null {
  // 留 4px 透明边防线性采样边缘渗色；最小 2×2
  const pad = 4;
  const w = Math.min(maxDim, Math.max(2, Math.ceil(plan.box.width * scale) + pad * 2));
  const h = Math.min(maxDim, Math.max(2, Math.ceil(plan.box.height * scale) + pad * 2));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.translate(w / 2, h / 2);
  ctx.scale(scale, scale);
  if (plan.content.kind === "text") {
    ctx.font = fontCss(plan.content.fontSize, plan.content.family);
    ctx.fillStyle = plan.content.color;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const line of plan.content.lines) ctx.fillText(line.text, line.dx, line.dy);
  } else if (markImage) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(markImage, -plan.content.width / 2, -plan.content.height / 2, plan.content.width, plan.content.height);
  } else {
    return null;
  }
  return c;
}

function stampSignature(plan: DrawPlan, scale: number): string {
  const s = scale.toFixed(3);
  if (plan.content.kind === "image") return `img:${plan.content.markId}:${plan.box.width.toFixed(1)}:${plan.box.height.toFixed(1)}:${s}`;
  return `txt:${plan.content.family}:${plan.content.fontSize.toFixed(2)}:${plan.content.color}:${s}:${plan.content.lines.map((l) => l.text).join("\n")}`;
}

/**
 * 尝试用 WebGPU 合成底图与水印并直接 GPU 拷入 targetCtx；返回 true 表示渲染完成，false 表示需回退 Canvas 2D。
 */
export async function renderWatermarkedGpu(
  targetCtx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  plan: DrawPlan | null,
  scale: number,
  markImage: CanvasImageSource | null,
  background?: string,
): Promise<boolean> {
  if (!plan || (plan.content.kind === "image" && !markImage)) return false;
  // 只有白色背景或透明背景走片元着色器快速路径
  if (background && background !== "#ffffff") return false;
  const st = await getGpu();
  if (!st) return false;

  const outW = targetCtx.canvas.width;
  const outH = targetCtx.canvas.height;
  const [srcW, srcH] = sourceSize(source);
  const maxDim = st.device.limits.maxTextureDimension2D;
  if (!outW || !outH || !srcW || !srcH || outW > maxDim || outH > maxDim || srcW > maxDim || srcH > maxDim) return false;

  try {
    // 1. 源图纹理缓存（同张照片拖水印时零重复上传！）
    if (st.sourceRef !== source || st.sourceW !== srcW || st.sourceH !== srcH || !st.sourceTex) {
      st.sourceTex?.destroy();
      st.sourceTex = st.device.createTexture({ size: [srcW, srcH], format: "rgba8unorm", usage: 0x04 | 0x02 | 0x10 }); // TEXTURE_BINDING | COPY_DST | RENDER_ATTACHMENT
      st.device.queue.copyExternalImageToTexture({ source }, { texture: st.sourceTex }, [srcW, srcH]);
      st.sourceRef = source;
      st.sourceW = srcW;
      st.sourceH = srcH;
    }

    // 2. 水印单图元纹理缓存（文字/Logo 内容与尺寸不变时拖动零重复光栅化！）
    const sig = stampSignature(plan, scale);
    let boxW = plan.box.width;
    let boxH = plan.box.height;
    if (st.stampKey !== sig || !st.stampTex) {
      const stampCanvas = rasterizeStamp(plan, scale, markImage, maxDim);
      if (!stampCanvas) return false;
      st.stampTex?.destroy();
      st.stampTex = st.device.createTexture({
        size: [stampCanvas.width, stampCanvas.height],
        format: "rgba8unorm",
        usage: 0x04 | 0x02 | 0x10,
      });
      st.device.queue.copyExternalImageToTexture({ source: stampCanvas }, { texture: st.stampTex }, [stampCanvas.width, stampCanvas.height]);
      st.stampKey = sig;
    }
    if (!st.stampTex) return false;
    // 补偿 4px 透明边
    boxW = st.stampTex.width / scale;
    boxH = st.stampTex.height / scale;

    if (st.canvas.width !== outW || st.canvas.height !== outH) {
      st.canvas.width = outW;
      st.canvas.height = outH;
      st.ctx.configure({ device: st.device, format: st.format, alphaMode: "premultiplied" });
    }

    const f32 = new Float32Array(16);
    const u32 = new Uint32Array(f32.buffer);
    const single = plan.centers[0] ?? { x: 0, y: 0 };
    f32[0] = outW;
    f32[1] = outH;
    f32[2] = boxW;
    f32[3] = boxH;
    f32[4] = single.x;
    f32[5] = single.y;
    f32[6] = plan.tile?.cellW ?? 1;
    f32[7] = plan.tile?.cellH ?? 1;
    f32[8] = plan.tile?.startX ?? 0;
    f32[9] = plan.tile?.startY ?? 0;
    f32[10] = 1 / scale;
    f32[11] = plan.rotation;
    f32[12] = plan.opacity;
    u32[13] = (plan.tile ? 1 : 0) | (background ? 2 : 0);
    st.device.queue.writeBuffer(st.uniformBuffer, 0, f32);

    const bindGroup = st.device.createBindGroup({
      layout: (st.pipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: st.uniformBuffer } },
        { binding: 1, resource: st.sampler },
        { binding: 2, resource: st.sourceTex.createView() },
        { binding: 3, resource: st.stampTex.createView() },
      ],
    });

    const encoder = st.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: st.ctx.getCurrentTexture().createView(),
          loadOp: "clear",
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(st.pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
    st.device.queue.submit([encoder.finish()]);

    // GPU-to-GPU 硬件位图拷入可见 2D 画布，保证与 Canvas 2D 回退共享同一画布节点
    targetCtx.save();
    targetCtx.setTransform(1, 0, 0, 1, 0, 0);
    targetCtx.clearRect(0, 0, outW, outH);
    targetCtx.drawImage(st.canvas, 0, 0);
    targetCtx.restore();
    return true;
  } catch {
    return false;
  }
}
