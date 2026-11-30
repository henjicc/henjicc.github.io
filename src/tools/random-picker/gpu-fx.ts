// 随机抽取舞台 WebGPU 特效引擎：直出可见 <canvas> 交换链，提供 5 套高性能特效（含 2400 颗 GPU Instanced 物理粒子与多套 WGSL 着色器）。
// 不支持 WebGPU 或设备丢失时无感回退到视觉等价的 Canvas 2D 渲染，绝不白屏或报错。

export type EffectId = "orbital" | "aurora" | "warp" | "singularity" | "minimal";

export const EFFECTS: readonly { id: EffectId; name: string; desc: string }[] = [
  { id: "orbital", name: "星环粒子", desc: "2400 颗引力轨道粒子，蓄力加速与中奖星尘冲击波" },
  { id: "aurora", name: "光幕流场", desc: "液态银蓝丝绸光场，揭晓瞬间横扫光刃" },
  { id: "warp", name: "赛博曲速", desc: "3D 透视网格与超光速星线，急刹锁定波纹" },
  { id: "singularity", name: "黑洞引力", desc: "吸积盘光子环高速旋涡与耀斑爆发" },
  { id: "minimal", name: "极简静雾", desc: "克制柔和的暗房聚光呼吸，适合严肃点名" },
] as const;

export function isEffectId(v: unknown): v is EffectId {
  return typeof v === "string" && EFFECTS.some((e) => e.id === v);
}

const PARTICLE_COUNT = 2400;

type GpuLike = {
  requestAdapter(): Promise<GpuAdapterLike | null>;
  getPreferredCanvasFormat(): string;
};
type GpuAdapterLike = { requestDevice(): Promise<GpuDeviceLike> };
type GpuDeviceLike = {
  lost: Promise<unknown>;
  createShaderModule(desc: { code: string }): unknown;
  createRenderPipeline(desc: unknown): unknown;
  createBuffer(desc: { size: number; usage: number }): GpuBufferLike;
  createBindGroup(desc: unknown): unknown;
  createCommandEncoder(): GpuEncoderLike;
  queue: {
    writeBuffer(buf: GpuBufferLike, offset: number, data: ArrayBufferView): void;
    submit(cmds: unknown[]): void;
  };
};
type GpuBufferLike = { destroy(): void };
type GpuEncoderLike = {
  beginRenderPass(desc: unknown): {
    setPipeline(p: unknown): void;
    setBindGroup(i: number, g: unknown): void;
    setVertexBuffer(slot: number, buf: GpuBufferLike): void;
    draw(vertexCount: number, instanceCount?: number): void;
    end(): void;
  };
  finish(): unknown;
};
type GpuCanvasContextLike = {
  configure(desc: { device: GpuDeviceLike; format: string; alphaMode: string }): void;
  getCurrentTexture(): { createView(): unknown };
};

// 全屏背景着色器（统一处理 5 种特效底场 + 中奖冲击波/光刃）
const BG_WGSL = /* wgsl */ `
struct Uniforms {
  res: vec2f,
  time: f32,
  phase: f32,
  energy: f32,
  burst: f32,
  mode: u32,
  pad: u32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VsOut {
  @builtin(position) pos: vec4f,
};

@vertex
fn vs(@builtin(vertex_index) idx: u32) -> VsOut {
  var verts = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var out: VsOut;
  out.pos = vec4f(verts[idx], 0.0, 1.0);
  return out;
}

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let s = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
}

fn fbm(pIn: vec2f) -> f32 {
  var p = pIn;
  var v = 0.0;
  var a = 0.5;
  let rot = mat2x2f(0.8, 0.6, -0.6, 0.8);
  for (var i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02 + vec2f(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let uv = in.pos.xy / max(u.res, vec2f(1.0));
  let aspect = u.res.x / max(u.res.y, 1.0);
  let p = vec2f((uv.x - 0.5) * aspect, uv.y - 0.45);
  let r = length(p);
  let burstAge = 1.0 - u.burst;
  let sky = vec3f(0.024, 0.714, 1.0);
  let silver = vec3f(0.95, 0.96, 0.98);
  var col = vec3f(0.027, 0.027, 0.027); // #070707

  if (u.mode == 0u) {
    // 0: 星环粒子底场 — 深空柔光晕 + 中奖扩张冲击波
    let aura = exp(-r * r * (2.6 - u.energy * 0.9)) * (0.09 + u.energy * 0.14);
    let ringR = mix(0.36, 0.27, u.energy);
    let ring = exp(-pow((r - ringR) * 14.0, 2.0)) * (0.07 + u.energy * 0.16);
    col += mix(silver, sky, 0.38) * aura + mix(sky, silver, 0.5) * ring;
    if (u.burst > 0.001) {
      let waveR = burstAge * 1.15;
      let wave = exp(-pow((r - waveR) * 26.0, 2.0)) * u.burst * u.burst;
      let flash = exp(-r * r * 3.5) * pow(u.burst, 3.0) * 0.55;
      col += mix(sky, silver, 0.65) * wave * 0.85 + silver * flash;
    }
  } else if (u.mode == 1u) {
    // 1: 光幕流场 — Domain-Warped 液态丝绸极光
    let q = vec2f(
      fbm(p * 2.1 + vec2f(u.phase * 0.14, -u.phase * 0.09)),
      fbm(p * 2.1 + vec2f(-u.phase * 0.11, u.phase * 0.16) + vec2f(4.2, 1.8))
    );
    let f = fbm(p * (2.4 + u.energy * 0.8) + q * (1.8 + u.energy * 0.9));
    let ribbon = smoothstep(0.32, 0.82, f);
    let veil = exp(-abs(p.y) * (2.4 - u.energy * 0.6)) * (0.5 + 0.5 * sin(p.x * 3.0 + f * 6.0 + u.phase * 0.9));
    let c1 = mix(vec3f(0.18, 0.22, 0.26), sky, 0.42 + u.energy * 0.25);
    col += c1 * ribbon * (0.24 + u.energy * 0.26) + silver * veil * ribbon * (0.12 + u.energy * 0.18);
    if (u.burst > 0.001) {
      // 横向光刃扫屏 + 中心柔光脉冲
      let sweepX = mix(-aspect * 0.7, aspect * 0.7, pow(burstAge, 0.7));
      let blade = exp(-pow((p.x - sweepX) * 14.0, 2.0)) * exp(-abs(p.y) * 2.8) * u.burst;
      let hline = exp(-abs(p.y) * 42.0) * pow(u.burst, 2.0) * 0.75;
      col += mix(sky, silver, 0.7) * blade * 0.85 + silver * hline;
    }
  } else if (u.mode == 2u) {
    // 2: 赛博曲速 — 3D 透视网格 + 曲速星流线
    let ay = max(abs(p.y), 0.022);
    let depth = 0.24 / ay;
    let gx = p.x * depth;
    let gz = depth + u.phase * 1.45;
    let lineX = 1.0 - smoothstep(0.0, 0.032, abs(fract(gx + 0.5) - 0.5));
    let lineZ = 1.0 - smoothstep(0.0, 0.032, abs(fract(gz) - 0.5));
    let grid = max(lineX, lineZ) * smoothstep(0.022, 0.18, abs(p.y)) * exp(-depth * 0.22);
    let horizon = exp(-abs(p.y) * 28.0) * (0.11 + u.energy * 0.18);

    // 放射状曲速星线
    let ang = atan2(p.y, p.x);
    let sector = floor((ang + 3.1415926) * 18.0);
    let seed = hash21(vec2f(sector, 3.7));
    let starT = fract(r * (2.6 - u.energy * 1.1) - u.phase * (0.55 + seed * 0.9) + seed);
    let starAng = abs(fract((ang + 3.1415926) * 18.0) - 0.5);
    let streak = smoothstep(0.06, 0.0, starAng) * smoothstep(0.84, 0.99, starT) * smoothstep(0.10, 0.45, r) * (0.22 + u.energy * 0.85);

    col += mix(silver, sky, 0.35 + u.energy * 0.3) * grid * (0.22 + u.energy * 0.2);
    col += mix(sky, silver, 0.55) * horizon + silver * streak * 0.65;
    if (u.burst > 0.001) {
      let lockR = 0.18 + burstAge * 0.85;
      let reticle = exp(-pow((r - lockR) * 32.0, 2.0)) * u.burst;
      let cross = (exp(-abs(p.x) * 80.0) + exp(-abs(p.y) * 80.0)) * exp(-r * 2.5) * pow(u.burst, 2.0);
      col += mix(sky, silver, 0.6) * reticle * 0.8 + silver * cross * 0.5;
    }
  } else if (u.mode == 3u) {
    // 3: 黑洞引力 — 相对论吸积盘与光子环（笛卡尔旋涡坐标采样，消除 atan2 接缝）
    let ang = atan2(p.y, p.x);
    let swirl = ang + (0.72 / (r + 0.14)) - u.phase * (0.85 + u.energy * 1.6);
    let swirlPos = vec2f(cos(swirl), sin(swirl)) * (r * 5.2 + 0.6);
    let disk = fbm(swirlPos + vec2f(u.phase * 0.15, -u.phase * 0.12));
    let photonR = mix(0.24, 0.20, u.energy);
    let photonRing = exp(-pow((r - photonR) * 30.0, 2.0)) * (0.52 + u.energy * 0.42);
    let halo = exp(-pow((r - photonR * 1.38) * 6.5, 2.0)) * (0.18 + disk * 0.55) * (0.42 + u.energy * 0.48);
    let eq = exp(-abs(p.y) * 16.0) * exp(-abs(r - photonR * 1.65) * 4.2) * (0.2 + disk * 0.5) * (0.35 + u.energy * 0.42);
    let holeMask = smoothstep(photonR * 0.72, photonR * 0.98, r);
    let cDisk = mix(sky, silver, clamp(disk * 0.85 + 0.25, 0.0, 1.0));
    col += (cDisk * (halo + eq) + silver * photonRing) * holeMask;
    if (u.burst > 0.001) {
      let jet = exp(-abs(p.x) * 34.0) * exp(-abs(p.y) * 1.9) * pow(u.burst, 1.8);
      let flare = exp(-pow((r - (photonR + burstAge * 0.9)) * 22.0, 2.0)) * u.burst;
      col += mix(sky, silver, 0.65) * (jet * 0.7 + flare * 0.85);
    }
  } else {
    // 4: 极简静雾 — 暗房柔光呼吸
    let spot = exp(-r * r * 2.2) * (0.055 + u.energy * 0.065 + sin(u.time * 1.2) * 0.01);
    col += silver * spot;
    if (u.burst > 0.001) {
      let pulse = exp(-r * r * 2.8) * pow(u.burst, 2.0) * 0.18;
      col += silver * pulse;
    }
  }

  // 四角暗房暗角收边，确保中心文字永远高对比易读
  let vig = 1.0 - smoothstep(0.45, 1.35, r);
  col *= mix(0.68, 1.0, vig);
  return vec4f(col, 1.0);
}
`;

// 2400 颗 GPU Instanced 粒子着色器（用于星环粒子模式，加色辉光直出）
const PARTICLE_WGSL = /* wgsl */ `
struct Uniforms {
  res: vec2f,
  time: f32,
  phase: f32,
  energy: f32,
  burst: f32,
  mode: u32,
  pad: u32,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct ParticleIn {
  @builtin(vertex_index) vid: u32,
  // x: baseAngle, y: baseRadius, z: speedFactor, w: seed
  @location(0) p0: vec4f,
  // x: tiltOffset, y: sizePx, z: tint(0=silver,1=sky), w: layer
  @location(1) p1: vec4f,
};

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) color: vec3f,
  @location(2) alpha: f32,
};

@vertex
fn vs(in: ParticleIn) -> VsOut {
  var corners = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let quad = corners[in.vid];
  let aspect = u.res.x / max(u.res.y, 1.0);
  let burstAge = 1.0 - u.burst;

  // 连续相位轨道角速度 + 中奖径向爆散（WGSL 用 select 代替三元运算符）
  let angle = in.p0.x + u.phase * in.p0.z * 0.55;
  let breathe = sin(u.time * 1.4 + in.p0.w * 6.2831) * 0.016;
  let shrink = mix(1.0, 0.84, u.energy);
  let explode = select(0.0, sin(burstAge * 3.14159) * (0.26 + in.p0.w * 0.58) * u.burst, u.burst > 0.001);
  let rad = in.p0.y * shrink + breathe + explode;

  // 轻微 3D 倾斜星环投影（中心留出暗房焦点区，衬托纯白大字）
  let zTilt = sin(angle + in.p1.x) * 0.28;
  let persp = 1.0 / (1.28 - zTilt * 0.35);
  let cx = cos(angle) * rad * persp;
  let cy = sin(angle) * rad * (0.64 + u.energy * 0.14) * persp + in.p1.x * 0.05 - 0.04;

  // 速度切线方向拉伸成精致星轨光尾
  let tx = -sin(angle);
  let ty = cos(angle) * (0.64 + u.energy * 0.14);
  let tLen = max(length(vec2f(tx, ty)), 0.001);
  let tang = vec2f(tx / tLen, ty / tLen);
  let norm = vec2f(-tang.y, tang.x);

  let basePx = in.p1.y * persp * (0.62 + u.energy * 0.18 + u.burst * 0.45);
  let stretch = 1.0 + u.energy * 3.4 + u.burst * 2.4;
  let offsetPx = tang * (quad.x * basePx * stretch) + norm * (quad.y * basePx);
  let ndc = vec2f((cx + offsetPx.x * 2.0 / u.res.y) / aspect * 2.0, -(cy + offsetPx.y * 2.0 / u.res.y) * 2.0);

  let sky = vec3f(0.06, 0.74, 1.0);
  let silver = vec3f(0.96, 0.98, 1.0);
  let tint = mix(silver, sky, in.p1.z * (0.52 + u.energy * 0.35));

  var out: VsOut;
  out.pos = vec4f(ndc, 0.0, 1.0);
  out.local = quad;
  out.color = tint;
  let depthAlpha = clamp((zTilt + 0.62) * 0.9, 0.18, 1.0);
  // 中心文字区自动柔和降亮，确保名字始终清晰锐利
  let centerDim = smoothstep(0.18, 0.36, length(vec2f(cx * 0.72, cy + 0.04)));
  out.alpha = depthAlpha * centerDim * (0.24 + u.energy * 0.24 + u.burst * 0.35) * in.p1.w;
  return out;
}

@fragment
fn fs(in: VsOut) -> @location(0) vec4f {
  let d = dot(in.local, in.local);
  if (d > 1.0) { discard; }
  let glow = pow(1.0 - d, 3.2);
  let a = glow * in.alpha;
  return vec4f(in.color * a, a);
}
`;

type FxGpuCore = {
  device: GpuDeviceLike;
  format: string;
  bgPipeline: unknown;
  particlePipeline: unknown;
  uniformBuffer: GpuBufferLike;
  particleBuffer: GpuBufferLike;
  bgBindGroup: unknown;
  particleBindGroup: unknown;
  uniformF32: Float32Array;
  uniformU32: Uint32Array;
  lost: boolean;
};

let fxCorePromise: Promise<FxGpuCore | null> | null = null;
let fxCoreResolved: FxGpuCore | null | undefined = undefined;
const fxLostListeners = new Set<() => void>();

function buildParticleData(): Float32Array {
  const data = new Float32Array(PARTICLE_COUNT * 8);
  // 确定性伪随机分布：三层不同半径与速度的星环粒子
  let s = 20261201;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const o = i * 8;
    const band = rand();
    const radius = band < 0.65 ? 0.34 + rand() * 0.2 : band < 0.9 ? 0.26 + rand() * 0.38 : 0.48 + rand() * 0.28;
    data[o + 0] = rand() * Math.PI * 2; // baseAngle
    data[o + 1] = radius; // baseRadius
    data[o + 2] = (0.35 + rand() * 0.95) * (band < 0.85 ? 1 : -0.65); // speedFactor
    data[o + 3] = rand(); // seed
    data[o + 4] = (rand() - 0.5) * 1.4; // tiltOffset
    data[o + 5] = 1.2 + Math.pow(rand(), 2.2) * 2.8; // sizePx
    data[o + 6] = rand() < 0.35 ? 1 : 0; // tint (sky vs silver)
    data[o + 7] = 0.45 + rand() * 0.55; // layer brightness
  }
  return data;
}

async function initFxCore(): Promise<FxGpuCore | null> {
  if (typeof navigator === "undefined") {
    fxCoreResolved = null;
    return null;
  }
  const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu;
  if (!gpu) {
    fxCoreResolved = null;
    return null;
  }
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      fxCoreResolved = null;
      return null;
    }
    const device = await adapter.requestDevice();
    const format = gpu.getPreferredCanvasFormat();

    const bgShader = device.createShaderModule({ code: BG_WGSL });
    const bgPipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: bgShader, entryPoint: "vs" },
      fragment: { module: bgShader, entryPoint: "fs", targets: [{ format }] },
      primitive: { topology: "triangle-list" },
    });

    const pShader = device.createShaderModule({ code: PARTICLE_WGSL });
    const particlePipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: pShader,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: 32,
            stepMode: "instance",
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x4" },
              { shaderLocation: 1, offset: 16, format: "float32x4" },
            ],
          },
        ],
      },
      fragment: {
        module: pShader,
        entryPoint: "fs",
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: "one", dstFactor: "one", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-list" },
    });

    const uniformBuffer = device.createBuffer({ size: 32, usage: 0x40 | 0x08 });
    const particleData = buildParticleData();
    const particleBuffer = device.createBuffer({ size: particleData.byteLength, usage: 0x20 | 0x08 }); // VERTEX | COPY_DST
    device.queue.writeBuffer(particleBuffer, 0, particleData);

    const bgBindGroup = device.createBindGroup({
      layout: (bgPipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });
    const particleBindGroup = device.createBindGroup({
      layout: (particlePipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });

    const uniformF32 = new Float32Array(8);
    const uniformU32 = new Uint32Array(uniformF32.buffer);
    const core: FxGpuCore = {
      device,
      format,
      bgPipeline,
      particlePipeline,
      uniformBuffer,
      particleBuffer,
      bgBindGroup,
      particleBindGroup,
      uniformF32,
      uniformU32,
      lost: false,
    };
    fxCoreResolved = core;
    void device.lost.then(() => {
      core.lost = true;
      core.uniformBuffer.destroy();
      core.particleBuffer.destroy();
      fxCorePromise = null;
      fxCoreResolved = undefined;
      for (const fn of fxLostListeners) fn();
    });
    return core;
  } catch {
    fxCoreResolved = null;
    return null;
  }
}

export function warmUpFxGpu(): Promise<boolean> {
  fxCorePromise ??= initFxCore();
  return fxCorePromise.then((c) => c !== null);
}

export function isFxGpuReadySync(): boolean | undefined {
  if (fxCoreResolved === undefined) return undefined;
  return fxCoreResolved !== null && !fxCoreResolved.lost;
}

const MODE_INDEX: Record<EffectId, number> = {
  orbital: 0,
  aurora: 1,
  warp: 2,
  singularity: 3,
  minimal: 4,
};

export type FxController = {
  setEffect: (effect: EffectId) => void;
  setRunning: (running: boolean) => void;
  triggerReveal: () => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

/** 绑定 WebGPU 直出动画循环；不可用时自动返回 null，由调用方切换 Canvas 2D 回退控制器。 */
export function mountGpuFx(canvas: HTMLCanvasElement, initialEffect: EffectId, onLost?: () => void): FxController | null {
  const core = fxCoreResolved;
  if (!core || core.lost) return null;
  const ctx = canvas.getContext("webgpu") as GpuCanvasContextLike | null;
  if (!ctx) return null;

  let effect: EffectId = initialEffect;
  let running = false;
  let energy = 0;
  let burst = 0;
  let time = 0;
  let phase = 0;
  let lastTs = performance.now();
  let width = Math.max(2, canvas.width || 640);
  let height = Math.max(2, canvas.height || 360);
  let configured = false;
  let disposed = false;
  let rafId = 0;

  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const handleLost = () => onLost?.();
  if (onLost) fxLostListeners.add(handleLost);

  function configureIfNeeded() {
    if (!core || core.lost) return false;
    if (!configured || canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      ctx!.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
      configured = true;
    }
    return true;
  }

  function frame(now: number) {
    if (disposed || !core || core.lost) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    const dt = reduced ? rawDt * 0.25 : rawDt;

    const target = running ? 1 : 0;
    energy += (target - energy) * (1 - Math.exp(-(running ? 7.5 : 4.5) * rawDt));
    burst = Math.max(0, burst - rawDt * 0.72);
    time += dt;
    phase += dt * (0.75 + energy * 5.2);

    if (configureIfNeeded()) {
      try {
        const f32 = core.uniformF32;
        const u32 = core.uniformU32;
        f32[0] = width;
        f32[1] = height;
        f32[2] = time;
        f32[3] = phase;
        f32[4] = energy;
        f32[5] = burst;
        u32[6] = MODE_INDEX[effect];
        u32[7] = 0;
        core.device.queue.writeBuffer(core.uniformBuffer, 0, f32);

        const encoder = core.device.createCommandEncoder();
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: ctx!.getCurrentTexture().createView(),
              loadOp: "clear",
              clearValue: { r: 0.027, g: 0.027, b: 0.027, a: 1 },
              storeOp: "store",
            },
          ],
        });
        pass.setPipeline(core.bgPipeline);
        pass.setBindGroup(0, core.bgBindGroup);
        pass.draw(3);
        if (effect === "orbital") {
          pass.setPipeline(core.particlePipeline);
          pass.setBindGroup(0, core.particleBindGroup);
          pass.setVertexBuffer(0, core.particleBuffer);
          pass.draw(6, PARTICLE_COUNT);
        }
        pass.end();
        core.device.queue.submit([encoder.finish()]);
      } catch {
        onLost?.();
        return;
      }
    }
    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    setEffect(next) {
      effect = next;
    },
    setRunning(next) {
      running = next;
    },
    triggerReveal() {
      burst = 1;
    },
    resize(w, h) {
      width = Math.max(2, Math.round(w));
      height = Math.max(2, Math.round(h));
      configured = false;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (onLost) fxLostListeners.delete(handleLost);
    },
  };
}

/** Canvas 2D 回退特效控制器：无 WebGPU 环境下同样提供 5 套流畅动效。 */
export function mountCanvas2dFx(canvas: HTMLCanvasElement, initialEffect: EffectId): FxController {
  const ctx = canvas.getContext("2d");
  let effect: EffectId = initialEffect;
  let running = false;
  let energy = 0;
  let burst = 0;
  let phase = 0;
  let lastTs = performance.now();
  let width = Math.max(2, canvas.width || 640);
  let height = Math.max(2, canvas.height || 360);
  let disposed = false;
  let rafId = 0;

  // 180 颗轻量 2D 粒子（无 GPU 时的平滑兜底）
  const particles = Array.from({ length: 180 }, (_, i) => ({
    angle: (i / 180) * Math.PI * 2 + (i % 7) * 0.13,
    radius: 0.22 + ((i * 37) % 100) / 360,
    speed: 0.4 + ((i * 53) % 100) / 110,
    size: 1.1 + ((i * 19) % 10) / 5,
    sky: i % 3 === 0,
  }));

  function frame(now: number) {
    if (disposed || !ctx) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    energy += ((running ? 1 : 0) - energy) * (1 - Math.exp(-(running ? 7 : 4.5) * dt));
    burst = Math.max(0, burst - dt * 0.72);
    phase += dt * (0.75 + energy * 4.5);

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.fillStyle = "#070707";
    ctx.fillRect(0, 0, width, height);
    const cx = width * 0.5;
    const cy = height * 0.45;
    const minSide = Math.min(width, height);
    const burstAge = 1 - burst;

    // 中心柔光底晕
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, minSide * 0.55);
    const a0 = effect === "minimal" ? 0.06 + energy * 0.05 : 0.1 + energy * 0.14 + burst * 0.2;
    g.addColorStop(0, effect === "aurora" || effect === "singularity" ? `rgba(6,182,255,${a0})` : `rgba(244,244,245,${a0})`);
    g.addColorStop(1, "rgba(7,7,7,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);

    if (effect === "orbital") {
      for (const p of particles) {
        const ang = p.angle + phase * p.speed * 0.5;
        const r = minSide * (p.radius * (1 - energy * 0.24) + (burst > 0 ? Math.sin(burstAge * Math.PI) * 0.26 * burst : 0));
        const x = cx + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r * (0.58 + energy * 0.16);
        ctx.fillStyle = p.sky ? `rgba(6,182,255,${0.32 + energy * 0.45})` : `rgba(244,244,245,${0.26 + energy * 0.45})`;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (1 + burst * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (effect === "warp") {
      ctx.strokeStyle = `rgba(244,244,245,${0.09 + energy * 0.12})`;
      ctx.lineWidth = 1;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 24, cy);
        ctx.lineTo(cx + i * (width * 0.18), height);
        ctx.stroke();
      }
      for (let i = 1; i <= 8; i++) {
        const t = ((i / 8 + phase * 0.25) % 1) ** 2;
        const y = cy + t * (height - cy);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    } else if (effect === "singularity") {
      ctx.strokeStyle = `rgba(244,244,245,${0.35 + energy * 0.4})`;
      ctx.lineWidth = 2 + energy * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, minSide * (0.22 - energy * 0.03), 0, Math.PI * 2);
      ctx.stroke();
    }

    if (burst > 0.01 && effect !== "minimal") {
      ctx.strokeStyle = `rgba(6,182,255,${burst * 0.65})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, minSide * (0.12 + burstAge * 0.55), 0, Math.PI * 2);
      ctx.stroke();
    }

    rafId = requestAnimationFrame(frame);
  }

  rafId = requestAnimationFrame(frame);

  return {
    setEffect(next) {
      effect = next;
    },
    setRunning(next) {
      running = next;
    },
    triggerReveal() {
      burst = 1;
    },
    resize(w, h) {
      width = Math.max(2, Math.round(w));
      height = Math.max(2, Math.round(h));
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
