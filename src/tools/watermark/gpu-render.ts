// WebGPU 水印合成管线：
// 1. 预览走直出交换链（createGpuPreviewSurface）：直接绑定可见 <canvas> 的 webgpu 上下文，
//    缓存底图纹理、水印图元纹理与 GPUBindGroup，拖动/旋转/平铺时每帧仅同步写入 64 字节 Uniform + draw(3)，零拷贝零异步延迟。
// 2. 导出走离屏 WebGPU 合成（renderWatermarkedGpu），与预览共享同一 GPUDevice 与管线。
// 3. 不支持 WebGPU、纹理超限或设备丢失时返回 false / null，调用方无感回退 Canvas 2D。
import { fontCss, rotatedBounds, type DrawPlan } from "./logic/plan";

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
    copyExternalImageToTexture(
      src: { source: CanvasImageSource },
      dst: { texture: GpuTextureLike; premultipliedAlpha?: boolean },
      size: [number, number],
    ): void;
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

// 全链路预乘 Alpha 合成：无锯齿黑边、零除法开销，并直接匹配 WebGPU canvas premultiplied 输出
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
  // bit 0: isTile, bit 1: opaqueWhiteBg, bit 2: hasMark, bits 8..15: radX, bits 16..23: radY
  flags: u32,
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
  let lx = delta.x * cosR + delta.y * sinR;
  let ly = -delta.x * sinR + delta.y * cosR;
  let suv = vec2f(lx / u.boxSize.x + 0.5, ly / u.boxSize.y + 0.5);
  if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) {
    return vec4f(0.0);
  }
  return textureSampleLevel(stampTex, linSampler, suv, 0.0);
}

fn blendOverPremul(dst: vec4f, src: vec4f) -> vec4f {
  return src + dst * (1.0 - src.a);
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let uv = in.pos.xy / u.outSize;
  var base = textureSampleLevel(srcTex, linSampler, uv, 0.0);
  if ((u.flags & 2u) != 0u) {
    base = vec4f(base.rgb + vec3f(1.0) * (1.0 - base.a), 1.0);
  }
  if ((u.flags & 4u) == 0u) {
    return base;
  }

  let p = in.pos.xy * u.invScale;
  let cosR = cos(u.rotation);
  let sinR = sin(u.rotation);

  if ((u.flags & 1u) == 0u) {
    let s = sampleStamp(p - u.singleCenter, cosR, sinR) * u.opacity;
    return blendOverPremul(base, s);
  }

  let radX = i32((u.flags >> 8u) & 0xffu);
  let radY = i32((u.flags >> 16u) & 0xffu);
  let baseRow = floor((p.y - u.tileStart.y) / u.tileCell.y);
  var color = base;
  for (var dr: i32 = -radY; dr <= radY; dr++) {
    let row = baseRow + f32(dr);
    let cy = u.tileStart.y + row * u.tileCell.y;
    let odd = abs(row - floor(row * 0.5) * 2.0) > 0.5;
    let shift = select(0.0, u.tileCell.x * 0.5, odd);
    let baseCol = floor((p.x - u.tileStart.x - shift) / u.tileCell.x);
    for (var dc: i32 = -radX; dc <= radX; dc++) {
      let col = baseCol + f32(dc);
      let cx = u.tileStart.x + shift + col * u.tileCell.x;
      let s = sampleStamp(p - vec2f(cx, cy), cosR, sinR) * u.opacity;
      if (s.a > 0.0005) {
        color = blendOverPremul(color, s);
      }
    }
  }
  return color;
}
`;

type GpuCore = {
  device: GpuDeviceLike;
  format: string;
  pipeline: unknown;
  bindGroupLayout: unknown;
  sampler: unknown;
  uniformBuffer: GpuBufferLike;
  uniformF32: Float32Array;
  uniformU32: Uint32Array;
  dummyStamp: GpuTextureLike;
  // 共享底图与水印图元纹理缓存（拖动/旋转/改透明度全程零重新上传）
  stampKey: string;
  stampTex: GpuTextureLike | null;
  sourceRef: CanvasImageSource | null;
  sourceW: number;
  sourceH: number;
  sourceTex: GpuTextureLike | null;
  cachedBindGroup: unknown;
  cachedBgSrc: GpuTextureLike | null;
  cachedBgStamp: GpuTextureLike | null;
  // 仅导出路径使用的离屏 WebGPU 画布
  exportCanvas: HTMLCanvasElement;
  exportCtx: GpuCanvasContextLike;
  lost: boolean;
};

let corePromise: Promise<GpuCore | null> | null = null;
let resolvedCore: GpuCore | null | undefined = undefined;
const lostListeners = new Set<() => void>();

async function initCore(): Promise<GpuCore | null> {
  if (typeof navigator === "undefined" || typeof document === "undefined") {
    resolvedCore = null;
    return null;
  }
  const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu;
  if (!gpu) {
    resolvedCore = null;
    return null;
  }
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      resolvedCore = null;
      return null;
    }
    const device = await adapter.requestDevice();
    const exportCanvas = document.createElement("canvas");
    const exportCtx = exportCanvas.getContext("webgpu") as GpuCanvasContextLike | null;
    if (!exportCtx) {
      resolvedCore = null;
      return null;
    }
    const format = gpu.getPreferredCanvasFormat();
    const shader = device.createShaderModule({ code: WGSL });
    const pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vs" },
      fragment: { module: shader, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });
    const bindGroupLayout = (pipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0);
    const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "clamp-to-edge", addressModeV: "clamp-to-edge" });
    // 16 × 4 bytes = 64 bytes 对齐
    const uniformBuffer = device.createBuffer({ size: 64, usage: 0x40 | 0x08 }); // UNIFORM | COPY_DST
    const uniformF32 = new Float32Array(16);
    const uniformU32 = new Uint32Array(uniformF32.buffer);
    // 空水印时的 1×1 透明占位纹理，保持管线绑定结构一致
    const dummyStamp = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: 0x04 | 0x02 });
    const core: GpuCore = {
      device,
      format,
      pipeline,
      bindGroupLayout,
      sampler,
      uniformBuffer,
      uniformF32,
      uniformU32,
      dummyStamp,
      stampKey: "",
      stampTex: null,
      sourceRef: null,
      sourceW: 0,
      sourceH: 0,
      sourceTex: null,
      cachedBindGroup: null,
      cachedBgSrc: null,
      cachedBgStamp: null,
      exportCanvas,
      exportCtx,
      lost: false,
    };
    resolvedCore = core;
    void device.lost.then(() => {
      core.lost = true;
      core.stampTex?.destroy();
      core.sourceTex?.destroy();
      core.dummyStamp.destroy();
      corePromise = null;
      resolvedCore = undefined;
      for (const fn of lostListeners) fn();
    });
    return core;
  } catch {
    resolvedCore = null;
    return null;
  }
}

export function initGpuCore(): Promise<GpuCore | null> {
  corePromise ??= initCore();
  return corePromise;
}

/** 同步读取已就绪的 WebGPU 核心状态；尚未探测时返回 undefined。 */
export function isWebGpuReadySync(): boolean | undefined {
  if (resolvedCore === undefined) return undefined;
  return resolvedCore !== null && !resolvedCore.lost;
}

export async function isWebGpuAvailable(): Promise<boolean> {
  return (await initGpuCore()) !== null;
}

function sourceSize(src: CanvasImageSource): [number, number] {
  if (src instanceof HTMLImageElement) return [src.naturalWidth || src.width, src.naturalHeight || src.height];
  if (src instanceof HTMLCanvasElement || src instanceof ImageBitmap || src instanceof OffscreenCanvas) return [src.width, src.height];
  return [0, 0];
}

function rasterizeStamp(plan: DrawPlan, scale: number, markImage: CanvasImageSource | null, maxDim: number): HTMLCanvasElement | null {
  // 留 8px 透明边防斜体字出头与线性滤波边缘渗色
  const pad = 8;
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

function drawOnCore(
  core: GpuCore,
  targetCtx: GpuCanvasContextLike,
  outW: number,
  outH: number,
  source: CanvasImageSource,
  plan: DrawPlan | null,
  scale: number,
  markImage: CanvasImageSource | null,
  opaqueWhiteBg: boolean,
): boolean {
  if (core.lost) return false;
  const [srcW, srcH] = sourceSize(source);
  const maxDim = core.device.limits.maxTextureDimension2D;
  if (!outW || !outH || !srcW || !srcH || outW > maxDim || outH > maxDim || srcW > maxDim || srcH > maxDim) return false;

  try {
    // 1. 底图纹理缓存（同张图拖水印全程零上传）
    if (core.sourceRef !== source || core.sourceW !== srcW || core.sourceH !== srcH || !core.sourceTex) {
      core.sourceTex?.destroy();
      core.sourceTex = core.device.createTexture({ size: [srcW, srcH], format: "rgba8unorm", usage: 0x04 | 0x02 | 0x10 });
      core.device.queue.copyExternalImageToTexture({ source }, { texture: core.sourceTex, premultipliedAlpha: true }, [srcW, srcH]);
      core.sourceRef = source;
      core.sourceW = srcW;
      core.sourceH = srcH;
    }

    // 2. 水印图元纹理缓存（拖动/旋转/改透明度/平铺平移全程零重绘零上传）
    const hasMark = Boolean(plan && (plan.content.kind === "text" || markImage));
    let activeStamp: GpuTextureLike = core.dummyStamp;
    let boxW = 1;
    let boxH = 1;
    if (hasMark && plan) {
      const sig = stampSignature(plan, scale);
      if (core.stampKey !== sig || !core.stampTex) {
        const stampCanvas = rasterizeStamp(plan, scale, markImage, maxDim);
        if (!stampCanvas) return false;
        core.stampTex?.destroy();
        core.stampTex = core.device.createTexture({
          size: [stampCanvas.width, stampCanvas.height],
          format: "rgba8unorm",
          usage: 0x04 | 0x02 | 0x10,
        });
        core.device.queue.copyExternalImageToTexture({ source: stampCanvas }, { texture: core.stampTex, premultipliedAlpha: true }, [
          stampCanvas.width,
          stampCanvas.height,
        ]);
        core.stampKey = sig;
      }
      if (!core.stampTex) return false;
      activeStamp = core.stampTex;
      boxW = core.stampTex.width / scale;
      boxH = core.stampTex.height / scale;
    }

    // 3. 复用 GPUBindGroup（纹理未变时零对象分配）
    if (!core.cachedBindGroup || core.cachedBgSrc !== core.sourceTex || core.cachedBgStamp !== activeStamp) {
      core.cachedBindGroup = core.device.createBindGroup({
        layout: core.bindGroupLayout,
        entries: [
          { binding: 0, resource: { buffer: core.uniformBuffer } },
          { binding: 1, resource: core.sampler },
          { binding: 2, resource: core.sourceTex.createView() },
          { binding: 3, resource: activeStamp.createView() },
        ],
      });
      core.cachedBgSrc = core.sourceTex;
      core.cachedBgStamp = activeStamp;
    }

    // 4. 计算旋转平铺所需的精确邻格半径，防止大角度长文字在紧间距下被裁切
    let radX = 1;
    let radY = 1;
    if (hasMark && plan?.tile) {
      const rb = rotatedBounds(boxW, boxH, plan.rotation);
      radX = Math.min(8, Math.max(1, Math.ceil(rb.width / 2 / plan.tile.cellW) + 1));
      radY = Math.min(8, Math.max(1, Math.ceil(rb.height / 2 / plan.tile.cellH) + 1));
    }

    const f32 = core.uniformF32;
    const u32 = core.uniformU32;
    const single = plan?.centers[0] ?? { x: 0, y: 0 };
    f32[0] = outW;
    f32[1] = outH;
    f32[2] = boxW;
    f32[3] = boxH;
    f32[4] = single.x;
    f32[5] = single.y;
    f32[6] = plan?.tile?.cellW ?? 1;
    f32[7] = plan?.tile?.cellH ?? 1;
    f32[8] = plan?.tile?.startX ?? 0;
    f32[9] = plan?.tile?.startY ?? 0;
    f32[10] = 1 / scale;
    f32[11] = plan?.rotation ?? 0;
    f32[12] = plan?.opacity ?? 1;
    u32[13] = (plan?.tile ? 1 : 0) | (opaqueWhiteBg ? 2 : 0) | (hasMark ? 4 : 0) | (radX << 8) | (radY << 16);
    core.device.queue.writeBuffer(core.uniformBuffer, 0, f32);

    const encoder = core.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: targetCtx.getCurrentTexture().createView(),
          loadOp: "clear",
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(core.pipeline);
    pass.setBindGroup(0, core.cachedBindGroup);
    pass.draw(3);
    pass.end();
    core.device.queue.submit([encoder.finish()]);
    return true;
  } catch {
    return false;
  }
}

export type GpuPreviewSurface = {
  /** 同步直出到可见画布，零拷贝、零 await。 */
  draw: (width: number, height: number, source: CanvasImageSource, plan: DrawPlan | null, scale: number, markImage: CanvasImageSource | null) => boolean;
  dispose: () => void;
};

/**
 * 为可见预览 <canvas> 创建直出交换链的 WebGPU 渲染面。
 * 必须在 WebGPU 核心已就绪后调用；设备丢失时通过 onLost 回调无缝切回 Canvas 2D。
 */
export function createGpuPreviewSurface(canvas: HTMLCanvasElement, onLost?: () => void): GpuPreviewSurface | null {
  const core = resolvedCore;
  if (!core || core.lost) return null;
  const ctx = canvas.getContext("webgpu") as GpuCanvasContextLike | null;
  if (!ctx) return null;

  let configuredW = 0;
  let configuredH = 0;
  const handleLost = () => onLost?.();
  if (onLost) lostListeners.add(handleLost);

  return {
    draw(width, height, source, plan, scale, markImage) {
      if (core.lost) return false;
      if (canvas.width !== width || canvas.height !== height || configuredW !== width || configuredH !== height) {
        canvas.width = width;
        canvas.height = height;
        ctx.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
        configuredW = width;
        configuredH = height;
      }
      return drawOnCore(core, ctx, width, height, source, plan, scale, markImage, false);
    },
    dispose() {
      if (onLost) lostListeners.delete(handleLost);
    },
  };
}

/**
 * 导出路径：用 WebGPU 离屏合成并拷入 2D 导出画布；返回 false 时调用方回退 Canvas 2D。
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
  if (background && background !== "#ffffff") return false;
  const core = await initGpuCore();
  if (!core || core.lost) return false;

  const outW = targetCtx.canvas.width;
  const outH = targetCtx.canvas.height;
  if (core.exportCanvas.width !== outW || core.exportCanvas.height !== outH) {
    core.exportCanvas.width = outW;
    core.exportCanvas.height = outH;
    core.exportCtx.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
  }
  const ok = drawOnCore(core, core.exportCtx, outW, outH, source, plan, scale, markImage, Boolean(background));
  if (!ok) return false;

  targetCtx.save();
  targetCtx.setTransform(1, 0, 0, 1, 0, 0);
  targetCtx.clearRect(0, 0, outW, outH);
  targetCtx.drawImage(core.exportCanvas, 0, 0);
  targetCtx.restore();
  return true;
}
