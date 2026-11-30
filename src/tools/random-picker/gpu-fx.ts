// 随机抽取舞台震撼动效引擎（WebGPU 双层景深直出 + Canvas 2D 同源物理回退）：
// - 待机态：0% GPU 自动休眠（纯粹深黑暗房）
// - 抽取中：4.8 秒慢热递进加速流光针丝 + 独立可控的渐强高频「滋滋滋」微震动
// - 揭晓瞬间：「砰！砰！砰！」三连环礼花炮（0ms 主炮强震 + 160ms 追炮中震 + 330ms 高空冠冕终爆），
//   双层画布渲染（后景层在文字后 + 透明前景层在文字前），去掉生硬光圈，保留柔光耀斑、带光尾星火与前后穿插的 3D 高饱和金属箔礼花！

const MAX_GLOW_BACK = 820;
const MAX_FOIL_BACK = 920;
const MAX_GLOW_FRONT = 320;
const MAX_FOIL_FRONT = 440;
const STREAK_COUNT = 160;
const ACCEL_DURATION = 5.0;

// 高饱和炫彩金属礼花色板（深黑暗房下极具张力与光泽感）
const PALETTE: readonly [number, number, number][] = [
  [1.0, 0.84, 0.26], // 炽烈流金
  [0.12, 0.82, 1.0], // 电光青蓝
  [1.0, 0.34, 0.44], // 烈焰珊瑚红
  [0.76, 0.44, 1.0], // 幻彩紫罗兰
  [0.22, 0.94, 0.72], // 翡翠流光青
  [1.0, 0.98, 0.92], // 闪耀暖铂白
  [1.0, 0.58, 0.16], // 炽橙琥珀
];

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
    writeBuffer(buf: GpuBufferLike, offset: number, data: ArrayBufferView, dataOffset?: number, size?: number): void;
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

// 共享高效 Instanced 着色器（同时服务加色光学发光管线与 3D 金属箔礼花管线，无光圈硬边）
// 每实例 12 个 float（48 bytes）：
//   i0 = (cxPx, cyPx, halfWPx, halfHPx)
//   i1 = (rotRad, shape, glint, alpha)
//        shape: 0=3D金属丝带矩形, 1=菱形箔片, 2=加速流光针丝/焰火尾迹, 3=高亮星火核心, 4=爆发柔光耀斑
//   i2 = (r, g, b, shade)
const INSTANCED_WGSL = /* wgsl */ `
struct Uniforms {
  res: vec2f,
  pad: vec2f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct In {
  @builtin(vertex_index) vid: u32,
  @location(0) i0: vec4f,
  @location(1) i1: vec4f,
  @location(2) i2: vec4f,
};

struct Out {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) color: vec3f,
  @location(2) info: vec4f, // x: shape, y: glint, z: alpha, w: shade
};

@vertex
fn vs(in: In) -> Out {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  let q = quad[in.vid];
  let c = cos(in.i1.x);
  let s = sin(in.i1.x);
  let px = q.x * (in.i0.z + 1.2);
  let py = q.y * (in.i0.w + 1.2);
  let rx = px * c - py * s;
  let ry = px * s + py * c;
  let screen = in.i0.xy + vec2f(rx, ry);
  let ndc = vec2f((screen.x / max(u.res.x, 1.0)) * 2.0 - 1.0, 1.0 - (screen.y / max(u.res.y, 1.0)) * 2.0);

  var out: Out;
  out.pos = vec4f(ndc, 0.0, 1.0);
  out.local = q;
  out.color = in.i2.rgb;
  out.info = vec4f(in.i1.y, in.i1.z, in.i1.w, in.i2.w);
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let shape = in.info.x;
  let glint = in.info.y;
  let alpha = in.info.z;
  let shade = in.info.w;
  var mask = 0.0;
  var col = in.color * shade;

  if (shape < 0.5) {
    // 0: 3D 金属箔礼花矩形（金属斜向高光 + 镜面爆闪）
    let d = max(abs(in.local.x), abs(in.local.y));
    mask = 1.0 - smoothstep(0.82, 1.0, d);
    let sheen = 0.85 + 0.3 * (in.local.x * 0.5 + in.local.y * 0.5 + 0.5);
    col = col * sheen + vec3f(1.0, 0.98, 0.92) * (glint * 0.92);
  } else if (shape < 1.5) {
    // 1: 锐利菱形金属箔片
    let d = abs(in.local.x) + abs(in.local.y);
    mask = 1.0 - smoothstep(0.8, 1.0, d);
    col = col + vec3f(1.0, 0.98, 0.92) * (glint * 0.95);
  } else if (shape < 2.5) {
    // 2: 极细锐利流光丝 / 焰火星火长尾
    let radial = 1.0 - smoothstep(0.0, 1.0, abs(in.local.y));
    let taper = smoothstep(-1.0, 0.55, in.local.x) * (1.0 - smoothstep(0.78, 1.0, in.local.x));
    mask = radial * radial * taper;
    col = mix(col, vec3f(1.0, 0.99, 0.95), smoothstep(0.15, 0.88, in.local.x) * 0.72);
  } else if (shape < 3.5) {
    // 3: 十字星芒 + 璀璨焰火核心
    let r2 = dot(in.local, in.local);
    if (r2 > 1.0) { discard; }
    let core = pow(1.0 - r2, 3.2);
    let cross = exp(-abs(in.local.x) * 14.0) * exp(-abs(in.local.y) * 2.8) + exp(-abs(in.local.y) * 14.0) * exp(-abs(in.local.x) * 2.8);
    mask = min(1.0, core + cross * 0.42);
    col = mix(col, vec3f(1.0, 0.99, 0.95), core * 0.9);
  } else {
    // 4: 爆发瞬间柔光耀斑（无硬边光圈，自然幂次柔散）
    let r2 = dot(in.local, in.local);
    if (r2 > 1.0) { discard; }
    mask = pow(1.0 - r2, 3.1);
    col = mix(col, vec3f(1.0, 0.98, 0.92), mask * 0.58);
  }

  let a = clamp(mask * alpha, 0.0, 1.0);
  if (a < 0.002) { discard; }
  return vec4f(col * a, a);
}
`;

type FxCore = {
  device: GpuDeviceLike;
  format: string;
  glowPipeline: unknown;
  foilPipeline: unknown;
  uniformBuffer: GpuBufferLike;
  glowBackBuffer: GpuBufferLike;
  foilBackBuffer: GpuBufferLike;
  glowFrontBuffer: GpuBufferLike;
  foilFrontBuffer: GpuBufferLike;
  glowBindGroup: unknown;
  foilBindGroup: unknown;
  uniformF32: Float32Array;
  lost: boolean;
};

let corePromise: Promise<FxCore | null> | null = null;
let coreResolved: FxCore | null | undefined = undefined;
const lostListeners = new Set<() => void>();

async function initCore(): Promise<FxCore | null> {
  if (typeof navigator === "undefined") {
    coreResolved = null;
    return null;
  }
  const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu;
  if (!gpu) {
    coreResolved = null;
    return null;
  }
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) {
      coreResolved = null;
      return null;
    }
    const device = await adapter.requestDevice();
    const format = gpu.getPreferredCanvasFormat();
    const shader = device.createShaderModule({ code: INSTANCED_WGSL });

    const vertexBuffers = [
      {
        arrayStride: 48,
        stepMode: "instance",
        attributes: [
          { shaderLocation: 0, offset: 0, format: "float32x4" },
          { shaderLocation: 1, offset: 16, format: "float32x4" },
          { shaderLocation: 2, offset: 32, format: "float32x4" },
        ],
      },
    ];

    // 管线 1：加色光学辉光（柔光耀斑 / 带光尾星火 / 加速流光）
    const glowPipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vs", buffers: vertexBuffers },
      fragment: {
        module: shader,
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

    // 管线 2：3D 金属箔礼花（预乘 Alpha 标准混合，高光与透明前景遮挡兼具）
    const foilPipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vs", buffers: vertexBuffers },
      fragment: {
        module: shader,
        entryPoint: "fs",
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-list" },
    });

    const uniformBuffer = device.createBuffer({ size: 16, usage: 0x40 | 0x08 });
    const glowBackBuffer = device.createBuffer({ size: MAX_GLOW_BACK * 48, usage: 0x20 | 0x08 });
    const foilBackBuffer = device.createBuffer({ size: MAX_FOIL_BACK * 48, usage: 0x20 | 0x08 });
    const glowFrontBuffer = device.createBuffer({ size: MAX_GLOW_FRONT * 48, usage: 0x20 | 0x08 });
    const foilFrontBuffer = device.createBuffer({ size: MAX_FOIL_FRONT * 48, usage: 0x20 | 0x08 });

    const glowBindGroup = device.createBindGroup({
      layout: (glowPipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });
    const foilBindGroup = device.createBindGroup({
      layout: (foilPipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });

    const core: FxCore = {
      device,
      format,
      glowPipeline,
      foilPipeline,
      uniformBuffer,
      glowBackBuffer,
      foilBackBuffer,
      glowFrontBuffer,
      foilFrontBuffer,
      glowBindGroup,
      foilBindGroup,
      uniformF32: new Float32Array(4),
      lost: false,
    };
    coreResolved = core;
    void device.lost.then(() => {
      core.lost = true;
      core.uniformBuffer.destroy();
      core.glowBackBuffer.destroy();
      core.foilBackBuffer.destroy();
      core.glowFrontBuffer.destroy();
      core.foilFrontBuffer.destroy();
      corePromise = null;
      coreResolved = undefined;
      for (const fn of lostListeners) fn();
    });
    return core;
  } catch {
    coreResolved = null;
    return null;
  }
}

export function warmUpFxGpu(): Promise<boolean> {
  corePromise ??= initCore();
  return corePromise.then((c) => c !== null);
}

export function isFxGpuReadySync(): boolean | undefined {
  if (coreResolved === undefined) return undefined;
  return coreResolved !== null && !coreResolved.lost;
}

// ---------------------------------------------------------------------------
// 慢热加速 + 渐强高频微震 + 「砰！砰！砰！」前后景分层礼花物理引擎
// ---------------------------------------------------------------------------

type Streak = {
  angle: number;
  depth: number;
  speed: number;
  tintIdx: number;
  thickness: number;
};

type FoilPiece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  w: number;
  h: number;
  drag: number;
  gravity: number;
  flutterPhase: number;
  flutterFreq: number;
  flutterAmp: number;
  life: number;
  maxLife: number;
  shape: 0 | 1;
  /** 0 = 文字后方（中远景），1 = 文字前方（近景大箔片） */
  layer: 0 | 1;
  color: readonly [number, number, number];
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  size: number;
  trailScale: number;
  twinkleFreq: number;
  twinklePhase: number;
  life: number;
  maxLife: number;
  layer: 0 | 1;
  color: readonly [number, number, number];
};

type Flash = {
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: readonly [number, number, number];
};

type PendingWave = {
  delay: number;
  run: () => void;
};

export type ShakeCallback = (txPx: number, tyPx: number, rotDeg: number) => void;

class CelebrationSim {
  streaks: Streak[] = [];
  foils: FoilPiece[] = [];
  sparks: Spark[] = [];
  flashes: Flash[] = [];
  waves: PendingWave[] = [];
  width = 1200;
  height = 800;
  dpr = 1;
  running = false;
  enabled = true;
  shakeEnabled = true;
  reduced = false;

  // 慢热蓄力计时（0 -> ACCEL_DURATION），同时驱动流光提速与高频「滋滋滋」渐强震动
  runElapsed = 0;
  momentum = 0;
  rumbleAmp = 0;
  rumbleClock = 0;

  // 三连爆强力物理阻尼震动（每炮猛冲再弹性回位）
  shakeAmp = 0;
  shakeClock = 0;
  shakeZeroed = true;

  glowBackBuf = new Float32Array(MAX_GLOW_BACK * 12);
  glowBackCount = 0;
  foilBackBuf = new Float32Array(MAX_FOIL_BACK * 12);
  foilBackCount = 0;
  glowFrontBuf = new Float32Array(MAX_GLOW_FRONT * 12);
  glowFrontCount = 0;
  foilFrontBuf = new Float32Array(MAX_FOIL_FRONT * 12);
  foilFrontCount = 0;

  constructor() {
    for (let i = 0; i < STREAK_COUNT; i++) {
      this.streaks.push({
        angle: Math.random() * Math.PI * 2,
        depth: 0.08 + Math.random() * 0.92,
        speed: 0.65 + Math.random() * 1.15,
        tintIdx: i % 5 === 0 ? 1 : i % 3 === 0 ? 0 : 5,
        thickness: 0.9 + Math.random() * 1.0,
      });
    }
  }

  hasActivity(): boolean {
    const visualActive =
      this.enabled &&
      (this.running ||
        this.momentum > 0.008 ||
        this.foils.length > 0 ||
        this.sparks.length > 0 ||
        this.flashes.length > 0);
    const shakeActive = this.shakeEnabled && !this.reduced && (this.running || this.rumbleAmp > 0.04 || this.shakeAmp > 0.14);
    return visualActive || shakeActive || this.waves.length > 0;
  }

  private kickShake(strengthPx: number) {
    if (!this.shakeEnabled || this.reduced) return;
    this.shakeAmp = Math.min(26, Math.max(this.shakeAmp * 0.52, strengthPx));
    this.shakeZeroed = false;
  }

  private addFlash(x: number, y: number, maxRadius: number, maxLife: number, color: readonly [number, number, number]) {
    this.flashes.push({ x, y, maxRadius, life: 0, maxLife, color });
  }

  private fireCannon(originX: number, originY: number, dirSign: 1 | -1, foilCount: number, sparkCount: number, speedMult: number) {
    if (!this.enabled) return;
    const h = this.height;
    const s = Math.max(0.75, Math.min(this.width, h) / 760);

    // 炮口瞬闪柔光（无圆环）
    this.addFlash(originX, originY, 180 * s, 0.28, PALETTE[0]!);

    for (let i = 0; i < foilCount; i++) {
      const spread = (26 + Math.random() * 50) * (Math.PI / 180);
      // 约 22% 分到文字前景层，带近景放大与提速，兼顾立体纵深与中签人名清晰度
      const layer: 0 | 1 = Math.random() < 0.22 ? 1 : 0;
      const depthScale = layer === 1 ? 1.2 + Math.random() * 0.26 : 0.88 + Math.random() * 0.16;
      const speed = (1.55 + Math.pow(Math.random(), 0.65) * 1.9) * h * speedMult * (layer === 1 ? 1.08 : 1.0);
      const isRibbon = Math.random() < 0.72;
      const sizeScale = (0.94 + Math.random() * 0.8) * s * depthScale;
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
      this.foils.push({
        x: originX + (Math.random() - 0.5) * 24 * s,
        y: originY + (Math.random() - 0.5) * 20 * s,
        vx: Math.cos(spread) * speed * dirSign,
        vy: -Math.sin(spread) * speed,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 17,
        vry: (Math.random() - 0.5) * 15,
        vrz: (Math.random() - 0.5) * 11,
        w: (isRibbon ? 7.4 + Math.random() * 6.5 : 5.0 + Math.random() * 3.2) * sizeScale,
        h: (isRibbon ? 2.7 + Math.random() * 1.9 : 5.0 + Math.random() * 3.2) * sizeScale,
        drag: (layer === 1 ? 2.35 : 2.6) + Math.random() * 1.35,
        gravity: (245 + Math.random() * 165) * s * (layer === 1 ? 1.08 : 1.0),
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 4 + Math.random() * 4.5,
        flutterAmp: (46 + Math.random() * 72) * s * depthScale,
        life: 0,
        maxLife: 2.8 + Math.random() * 1.9,
        shape: isRibbon ? 0 : 1,
        layer,
        color,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const spread = (22 + Math.random() * 54) * (Math.PI / 180);
      const layer: 0 | 1 = Math.random() < 0.22 ? 1 : 0;
      const speed = (1.75 + Math.random() * 2.15) * h * speedMult;
      const color = i % 3 === 0 ? PALETTE[0]! : i % 3 === 1 ? PALETTE[6]! : PALETTE[5]!;
      this.sparks.push({
        x: originX,
        y: originY,
        vx: Math.cos(spread) * speed * dirSign,
        vy: -Math.sin(spread) * speed,
        drag: 3.1 + Math.random() * 1.4,
        gravity: 190 * s,
        size: (2.2 + Math.random() * 2.8) * s * (layer === 1 ? 1.15 : 1.0),
        trailScale: 0.04 + Math.random() * 0.025,
        twinkleFreq: 16 + Math.random() * 14,
        twinklePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.75,
        layer,
        color,
      });
    }
  }

  private fireCrownBurst(cx: number, cy: number, foilCount: number, sparkCount: number, flareRadius: number, colorHint: readonly [number, number, number]) {
    if (!this.enabled) return;
    const minSide = Math.min(this.width, this.height);
    const s = Math.max(0.75, minSide / 760);

    // 仅保留柔和光学爆发晕光，去掉环状光圈
    this.addFlash(cx, cy, flareRadius, 0.38, colorHint);

    for (let i = 0; i < foilCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const layer: 0 | 1 = Math.random() < 0.22 ? 1 : 0;
      const depthScale = layer === 1 ? 1.2 + Math.random() * 0.25 : 0.88 + Math.random() * 0.16;
      const spd = (0.58 + Math.pow(Math.random(), 0.7) * 1.48) * minSide * (layer === 1 ? 1.06 : 1.0);
      const isRibbon = Math.random() < 0.65;
      const sizeScale = (0.85 + Math.random() * 0.75) * s * depthScale;
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
      this.foils.push({
        x: cx + (Math.random() - 0.5) * 44 * s,
        y: cy + (Math.random() - 0.5) * 26 * s,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.22 * this.height,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 18,
        vry: (Math.random() - 0.5) * 16,
        vrz: (Math.random() - 0.5) * 12,
        w: (isRibbon ? 6.8 + Math.random() * 5.2 : 4.8 + Math.random() * 2.8) * sizeScale,
        h: (isRibbon ? 2.5 + Math.random() * 1.6 : 4.8 + Math.random() * 2.8) * sizeScale,
        drag: (layer === 1 ? 2.55 : 2.85) + Math.random() * 1.3,
        gravity: (220 + Math.random() * 145) * s,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 4 + Math.random() * 4.5,
        flutterAmp: 44 * s * depthScale,
        life: 0,
        maxLife: 2.3 + Math.random() * 1.7,
        shape: isRibbon ? 0 : 1,
        layer,
        color,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const layer: 0 | 1 = Math.random() < 0.22 ? 1 : 0;
      const spd = (0.68 + Math.pow(Math.random(), 0.62) * 1.58) * minSide;
      const color = i % 4 === 0 ? PALETTE[1]! : i % 2 === 0 ? PALETTE[0]! : PALETTE[5]!;
      this.sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        drag: 3.3 + Math.random() * 1.5,
        gravity: 120 * s,
        size: (2.3 + Math.random() * 3.0) * s * (layer === 1 ? 1.15 : 1.0),
        trailScale: 0.045 + Math.random() * 0.025,
        twinkleFreq: 18 + Math.random() * 14,
        twinklePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.85,
        layer,
        color,
      });
    }
  }

  /** 引爆「砰！砰！砰！」三连环礼花演出（礼花动效与界面震动各自独立受控） */
  burst() {
    if (!this.enabled && !this.shakeEnabled) return;
    this.runElapsed = 0;
    this.momentum = 0;
    this.rumbleAmp = 0;
    this.waves.length = 0;

    if (this.foils.length > 460) this.foils.splice(0, this.foils.length - 460);
    if (this.sparks.length > 280) this.sparks.splice(0, this.sparks.length - 280);

    const w = this.width;
    const h = this.height;
    const minSide = Math.min(w, h);

    // 第 1 声「砰！」（0ms）：左右底角双主炮轰鸣 + 中央璀璨炸裂 + 强冲击晃动
    this.kickShake(18);
    this.fireCannon(w * 0.03, h * 0.97, 1, 155, 58, 1.06);
    this.fireCannon(w * 0.97, h * 0.97, -1, 155, 58, 1.06);
    this.fireCrownBurst(w * 0.5, h * 0.44, 72, 96, minSide * 0.44, PALETTE[0]!);

    // 第 2 声「砰！」（160ms）：中段侧翼二次追炮 + 明显二次冲击晃动
    this.waves.push({
      delay: 0.16,
      run: () => {
        this.kickShake(11.5);
        this.fireCannon(w * 0.16, h * 0.94, 1, 102, 42, 0.96);
        this.fireCannon(w * 0.84, h * 0.94, -1, 102, 42, 0.96);
        if (this.enabled) this.addFlash(w * 0.5, h * 0.44, minSide * 0.36, 0.3, PALETTE[1]!);
      },
    });

    // 第 3 声「砰！」（330ms）：高空双冠冕终爆烟花 + 余震收官
    this.waves.push({
      delay: 0.33,
      run: () => {
        this.kickShake(8.5);
        this.fireCrownBurst(w * 0.32, h * 0.28, 76, 68, minSide * 0.32, PALETTE[2]!);
        this.fireCrownBurst(w * 0.68, h * 0.26, 76, 68, minSide * 0.32, PALETTE[3]!);
      },
    });
  }

  step(dt: number, onShake?: ShakeCallback) {
    // 1. 推进三连环礼花炮定时队列
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i]!;
      wave.delay -= dt;
      if (wave.delay <= 0) {
        this.waves.splice(i, 1);
        wave.run();
      }
    }

    // 2. 渐进蓄力进度：正常快节奏起步，5 秒内平滑越提越快，同时驱动加速流光和渐强高频「滋滋滋」微震
    let rawCharge = 0;
    if (this.running) {
      this.runElapsed = Math.min(ACCEL_DURATION + 1.5, this.runElapsed + dt);
      rawCharge = Math.min(1, this.runElapsed / ACCEL_DURATION);
    } else {
      this.runElapsed = 0;
    }

    const targetMomentum = this.enabled && this.running ? 0.34 + 0.66 * Math.pow(rawCharge, 1.45) : 0;
    const momRate = targetMomentum > this.momentum ? 7.5 : 12.0;
    this.momentum += (targetMomentum - this.momentum) * (1 - Math.exp(-momRate * dt));
    if (this.momentum < 0.002 && !this.running) this.momentum = 0;

    // 3. 合成界面震动 = 蓄力期渐强高频「滋滋滋」微震 + 爆炸期强力阻尼冲击晃动
    const canShake = this.shakeEnabled && !this.reduced;
    const targetRumble = canShake && this.running ? Math.pow(rawCharge, 1.9) * 5.8 : 0;
    const rumbleRate = targetRumble > this.rumbleAmp ? 6.0 : 18.0;
    this.rumbleAmp += (targetRumble - this.rumbleAmp) * (1 - Math.exp(-rumbleRate * dt));
    if (this.rumbleAmp < 0.03 && !this.running) this.rumbleAmp = 0;

    let totalX = 0;
    let totalY = 0;
    let totalRot = 0;

    if (canShake && this.rumbleAmp > 0.035) {
      // 高频多谐波嗡震（25~40Hz 级别），越临近满速频率越高、振幅越强，呈现鲜明「滋滋滋滋」蓄力感
      this.rumbleClock += dt * (155 + 95 * rawCharge);
      const t = this.rumbleClock;
      totalX += (Math.sin(t) * 0.55 + Math.cos(t * 1.73) * 0.3 + Math.sin(t * 2.89) * 0.15) * this.rumbleAmp;
      totalY += (Math.cos(t * 1.29) * 0.55 + Math.sin(t * 2.11) * 0.3 + Math.cos(t * 3.17) * 0.15) * this.rumbleAmp;
      totalRot += Math.sin(t * 1.47) * (this.rumbleAmp * 0.085);
      this.shakeZeroed = false;
    }

    if (canShake && this.shakeAmp > 0.14) {
      this.shakeClock += dt * 58;
      this.shakeAmp *= Math.exp(-8.6 * dt);
      totalX += (Math.sin(this.shakeClock * 1.17) + Math.cos(this.shakeClock * 2.31) * 0.55) * this.shakeAmp * 0.78;
      totalY += (Math.cos(this.shakeClock * 1.43) + Math.sin(this.shakeClock * 2.09) * 0.55) * this.shakeAmp * 0.78;
      totalRot += Math.sin(this.shakeClock * 1.73) * (this.shakeAmp * 0.095);
      this.shakeZeroed = false;
    } else if (this.shakeAmp <= 0.14) {
      this.shakeAmp = 0;
    }

    if (totalX !== 0 || totalY !== 0 || totalRot !== 0) {
      onShake?.(totalX, totalY, totalRot);
    } else if (!this.shakeZeroed) {
      this.shakeZeroed = true;
      onShake?.(0, 0, 0);
    }

    let gbIdx = 0;
    let fbIdx = 0;
    let gfIdx = 0;
    let ffIdx = 0;
    const gbBuf = this.glowBackBuf;
    const fbBuf = this.foilBackBuf;
    const gfBuf = this.glowFrontBuf;
    const ffBuf = this.foilFrontBuf;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.44;
    const maxR = Math.hypot(w * 0.6, h * 0.62);

    // 4. 爆发柔光耀斑（仅后景层，纯粹柔和辉光，无圆环）
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]!;
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.flashes.splice(i, 1);
        continue;
      }
      if (gbIdx >= MAX_GLOW_BACK) continue;
      const t = fl.life / fl.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const rad = fl.maxRadius * (0.45 + 0.62 * easeOut);
      const alpha = Math.pow(1 - t, 2.3) * 0.4;
      const o = gbIdx * 12;
      gbBuf[o + 0] = fl.x;
      gbBuf[o + 1] = fl.y;
      gbBuf[o + 2] = rad;
      gbBuf[o + 3] = rad;
      gbBuf[o + 4] = 0;
      gbBuf[o + 5] = 4;
      gbBuf[o + 6] = 0;
      gbBuf[o + 7] = alpha;
      gbBuf[o + 8] = fl.color[0];
      gbBuf[o + 9] = fl.color[1];
      gbBuf[o + 10] = fl.color[2];
      gbBuf[o + 11] = 1;
      gbIdx++;
    }

    // 5. 渐进加速径向流光针丝（仅后景层，起步即利落、随后持续提速，不遮挡居中切换人名）
    if (this.enabled && this.momentum > 0.008) {
      const m = this.momentum;
      const accel = 0.55 + m * m * 3.2;
      for (const st of this.streaks) {
        st.depth -= st.speed * accel * dt;
        if (st.depth <= 0.035) {
          st.depth = 0.85 + Math.random() * 0.25;
          st.angle = Math.random() * Math.PI * 2;
        }
        const inv = 1 / st.depth;
        const radial = Math.min(maxR * 1.2, (inv - 1) * Math.min(w, h) * 0.13);
        const safeInner = Math.min(w, h) * 0.15;
        if (radial < safeInner || gbIdx >= MAX_GLOW_BACK) continue;
        const len = Math.min(maxR * 0.4, (14 + radial * 0.26) * (0.3 + m * 1.85) * this.dpr);
        const px = cx + Math.cos(st.angle) * (radial + len * 0.35);
        const py = cy + Math.sin(st.angle) * (radial + len * 0.35);
        const fadeIn = Math.min(1, (radial - safeInner) / (safeInner * 1.1));
        const fadeOut = Math.max(0, 1 - radial / (maxR * 1.15));
        const alpha = fadeIn * fadeOut * Math.pow(m, 0.85) * (0.32 + 0.62 * Math.min(1, inv * 0.17));
        if (alpha < 0.01) continue;
        const col = PALETTE[st.tintIdx]!;
        const o = gbIdx * 12;
        gbBuf[o + 0] = px;
        gbBuf[o + 1] = py;
        gbBuf[o + 2] = len * 0.5;
        gbBuf[o + 3] = st.thickness * this.dpr;
        gbBuf[o + 4] = st.angle;
        gbBuf[o + 5] = 2;
        gbBuf[o + 6] = 0;
        gbBuf[o + 7] = alpha;
        gbBuf[o + 8] = col[0];
        gbBuf[o + 9] = col[1];
        gbBuf[o + 10] = col[2];
        gbBuf[o + 11] = 1;
        gbIdx++;
      }
    }

    // 6. 璀璨焰火星火（按 layer 分发至文字后方/前方加色缓冲）
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]!;
      sp.life += dt;
      if (sp.life >= sp.maxLife || sp.y > h + 60 * this.dpr) {
        this.sparks.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-sp.drag * dt);
      sp.vx *= damp;
      sp.vy = sp.vy * damp + sp.gravity * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;

      const remain = 1 - sp.life / sp.maxLife;
      const twinkle = 0.6 + 0.4 * Math.sin(sp.life * sp.twinkleFreq + sp.twinklePhase);
      const alpha = Math.min(1, remain * 1.55) * twinkle;
      const spd = Math.hypot(sp.vx, sp.vy);
      const front = sp.layer === 1;
      const dst = front ? gfBuf : gbBuf;
      const cap = front ? MAX_GLOW_FRONT : MAX_GLOW_BACK;
      let idx = front ? gfIdx : gbIdx;

      if (spd > 140 * this.dpr && idx < cap) {
        const trailLen = Math.min(95 * this.dpr, spd * sp.trailScale);
        const ang = Math.atan2(sp.vy, sp.vx);
        const o = idx * 12;
        dst[o + 0] = sp.x - Math.cos(ang) * trailLen * 0.45;
        dst[o + 1] = sp.y - Math.sin(ang) * trailLen * 0.45;
        dst[o + 2] = trailLen * 0.5;
        dst[o + 3] = Math.max(1.1 * this.dpr, sp.size * 0.42);
        dst[o + 4] = ang;
        dst[o + 5] = 2;
        dst[o + 6] = 0;
        dst[o + 7] = alpha * 0.82;
        dst[o + 8] = sp.color[0];
        dst[o + 9] = sp.color[1];
        dst[o + 10] = sp.color[2];
        dst[o + 11] = 1;
        idx++;
      }

      if (idx < cap) {
        const o = idx * 12;
        dst[o + 0] = sp.x;
        dst[o + 1] = sp.y;
        dst[o + 2] = sp.size * 2.1;
        dst[o + 3] = sp.size * 2.1;
        dst[o + 4] = 0;
        dst[o + 5] = 3;
        dst[o + 6] = 0;
        dst[o + 7] = alpha;
        dst[o + 8] = sp.color[0];
        dst[o + 9] = sp.color[1];
        dst[o + 10] = sp.color[2];
        dst[o + 11] = 1;
        idx++;
      }

      if (front) gfIdx = idx;
      else gbIdx = idx;
    }

    // 7. 3D 翻滚金属箔礼花（按 layer 分发至文字后景层与前景层）
    for (let i = this.foils.length - 1; i >= 0; i--) {
      const p = this.foils[i]!;
      p.life += dt;
      if (p.life >= p.maxLife || p.y > h + 100 * this.dpr) {
        this.foils.splice(i, 1);
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;

      const sway = Math.sin(p.life * p.flutterFreq + p.flutterPhase) * p.flutterAmp * Math.min(1, p.life * 2.4);
      p.x += (p.vx + sway) * dt;
      p.y += p.vy * dt;

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const front = p.layer === 1;
      const dst = front ? ffBuf : fbBuf;
      const cap = front ? MAX_FOIL_FRONT : MAX_FOIL_BACK;
      const idx = front ? ffIdx : fbIdx;
      if (idx >= cap) continue;

      const remain = 1 - p.life / p.maxLife;
      const alpha = Math.min(1, remain * 2.8);
      const cx3 = Math.cos(p.rx);
      const cy3 = Math.cos(p.ry);
      const normalZ = cx3 * cy3;
      const hh = p.h * Math.max(0.18, Math.abs(cx3));
      const hw = p.w * Math.max(0.34, 0.56 + 0.44 * Math.abs(cy3));
      const facing = Math.abs(normalZ);
      const glint = Math.pow(facing, 5.2);
      const shade = normalZ >= 0 ? 0.96 + 0.22 * facing : 0.65 + 0.22 * facing;

      const o = idx * 12;
      dst[o + 0] = p.x;
      dst[o + 1] = p.y;
      dst[o + 2] = hw;
      dst[o + 3] = hh;
      dst[o + 4] = p.rz;
      dst[o + 5] = p.shape;
      dst[o + 6] = glint;
      dst[o + 7] = alpha;
      dst[o + 8] = p.color[0];
      dst[o + 9] = p.color[1];
      dst[o + 10] = p.color[2];
      dst[o + 11] = shade;

      if (front) ffIdx++;
      else fbIdx++;
    }

    this.glowBackCount = gbIdx;
    this.foilBackCount = fbIdx;
    this.glowFrontCount = gfIdx;
    this.foilFrontCount = ffIdx;
  }
}

export type FxController = {
  setEnabled: (enabled: boolean) => void;
  setShakeEnabled: (enabled: boolean) => void;
  setRunning: (running: boolean) => void;
  triggerReveal: () => void;
  resize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
};

/** 绑定 WebGPU 前后双画布景深直出控制器；静止自动休眠 0% GPU。 */
export function mountGpuFx(
  backCanvas: HTMLCanvasElement,
  frontCanvas: HTMLCanvasElement,
  enabled: boolean,
  shakeEnabled: boolean,
  onShake?: ShakeCallback,
  onLost?: () => void,
): FxController | null {
  const core = coreResolved;
  if (!core || core.lost) return null;
  const backCtx = backCanvas.getContext("webgpu") as GpuCanvasContextLike | null;
  const frontCtx = frontCanvas.getContext("webgpu") as GpuCanvasContextLike | null;
  if (!backCtx || !frontCtx) return null;

  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.shakeEnabled = shakeEnabled;
  sim.reduced = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  sim.width = Math.max(2, backCanvas.width || 640);
  sim.height = Math.max(2, backCanvas.height || 360);
  let configured = false;
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  const handleLost = () => onLost?.();
  if (onLost) lostListeners.add(handleLost);

  function renderOneFrame() {
    if (!core || core.lost) return false;
    if (
      !configured ||
      backCanvas.width !== sim.width ||
      backCanvas.height !== sim.height ||
      frontCanvas.width !== sim.width ||
      frontCanvas.height !== sim.height
    ) {
      backCanvas.width = sim.width;
      backCanvas.height = sim.height;
      frontCanvas.width = sim.width;
      frontCanvas.height = sim.height;
      backCtx!.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
      frontCtx!.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
      configured = true;
    }
    try {
      core.uniformF32[0] = sim.width;
      core.uniformF32[1] = sim.height;
      core.device.queue.writeBuffer(core.uniformBuffer, 0, core.uniformF32);
      if (sim.glowBackCount > 0) core.device.queue.writeBuffer(core.glowBackBuffer, 0, sim.glowBackBuf, 0, sim.glowBackCount * 12);
      if (sim.foilBackCount > 0) core.device.queue.writeBuffer(core.foilBackBuffer, 0, sim.foilBackBuf, 0, sim.foilBackCount * 12);
      if (sim.glowFrontCount > 0) core.device.queue.writeBuffer(core.glowFrontBuffer, 0, sim.glowFrontBuf, 0, sim.glowFrontCount * 12);
      if (sim.foilFrontCount > 0) core.device.queue.writeBuffer(core.foilFrontBuffer, 0, sim.foilFrontBuf, 0, sim.foilFrontCount * 12);

      const encoder = core.device.createCommandEncoder();

      // Pass 1：文字后方深黑暗房 + 加速流光 + 柔光耀斑 + 中远景礼花
      const backPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: backCtx!.getCurrentTexture().createView(),
            loadOp: "clear",
            clearValue: { r: 0.027, g: 0.027, b: 0.027, a: 1 },
            storeOp: "store",
          },
        ],
      });
      if (sim.glowBackCount > 0) {
        backPass.setPipeline(core.glowPipeline);
        backPass.setBindGroup(0, core.glowBindGroup);
        backPass.setVertexBuffer(0, core.glowBackBuffer);
        backPass.draw(6, sim.glowBackCount);
      }
      if (sim.foilBackCount > 0) {
        backPass.setPipeline(core.foilPipeline);
        backPass.setBindGroup(0, core.foilBindGroup);
        backPass.setVertexBuffer(0, core.foilBackBuffer);
        backPass.draw(6, sim.foilBackCount);
      }
      backPass.end();

      // Pass 2：文字前方全透明前景层 + 近景大礼花箔片 + 飞掠星火
      const frontPass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: frontCtx!.getCurrentTexture().createView(),
            loadOp: "clear",
            clearValue: { r: 0, g: 0, b: 0, a: 0 },
            storeOp: "store",
          },
        ],
      });
      if (sim.glowFrontCount > 0) {
        frontPass.setPipeline(core.glowPipeline);
        frontPass.setBindGroup(0, core.glowBindGroup);
        frontPass.setVertexBuffer(0, core.glowFrontBuffer);
        frontPass.draw(6, sim.glowFrontCount);
      }
      if (sim.foilFrontCount > 0) {
        frontPass.setPipeline(core.foilPipeline);
        frontPass.setBindGroup(0, core.foilBindGroup);
        frontPass.setVertexBuffer(0, core.foilFrontBuffer);
        frontPass.draw(6, sim.foilFrontCount);
      }
      frontPass.end();

      core.device.queue.submit([encoder.finish()]);
      return true;
    } catch {
      onLost?.();
      return false;
    }
  }

  function loop(now: number) {
    rafId = 0;
    if (disposed || !core || core.lost) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    sim.step(sim.reduced ? rawDt * 0.5 : rawDt, onShake);
    if (!renderOneFrame()) return;
    if (sim.hasActivity()) rafId = requestAnimationFrame(loop);
  }

  function wake() {
    if (disposed || rafId) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  renderOneFrame();

  return {
    setEnabled(next) {
      sim.enabled = next;
      if (!next) {
        sim.foils.length = 0;
        sim.sparks.length = 0;
        sim.flashes.length = 0;
        sim.momentum = 0;
        sim.glowBackCount = 0;
        sim.foilBackCount = 0;
        sim.glowFrontCount = 0;
        sim.foilFrontCount = 0;
        renderOneFrame();
      } else if (sim.running) {
        wake();
      }
    },
    setShakeEnabled(next) {
      sim.shakeEnabled = next;
      if (!next) {
        sim.rumbleAmp = 0;
        sim.shakeAmp = 0;
        sim.shakeZeroed = true;
        onShake?.(0, 0, 0);
      } else if (sim.running) {
        wake();
      }
    },
    setRunning(next) {
      sim.running = next;
      if (!next) sim.runElapsed = 0;
      if (sim.hasActivity()) wake();
    },
    triggerReveal() {
      if (!sim.enabled && !sim.shakeEnabled) return;
      sim.burst();
      wake();
    },
    resize(w, h, dpr) {
      sim.width = Math.max(2, Math.round(w));
      sim.height = Math.max(2, Math.round(h));
      sim.dpr = dpr;
      configured = false;
      renderOneFrame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      onShake?.(0, 0, 0);
      if (onLost) lostListeners.delete(handleLost);
    },
  };
}

/** Canvas 2D 回退控制器：完整运行同一套前后双层景深礼花、慢热加速与独立震动。 */
export function mountCanvas2dFx(
  backCanvas: HTMLCanvasElement,
  frontCanvas: HTMLCanvasElement,
  enabled: boolean,
  shakeEnabled: boolean,
  onShake?: ShakeCallback,
): FxController {
  const backCtx = backCanvas.getContext("2d");
  const frontCtx = frontCanvas.getContext("2d");
  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.shakeEnabled = shakeEnabled;
  sim.reduced = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  sim.width = Math.max(2, backCanvas.width || 640);
  sim.height = Math.max(2, backCanvas.height || 360);
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  function drawBuffer(ctx: CanvasRenderingContext2D | null, buf: Float32Array, count: number, additive: boolean) {
    if (!ctx || !count) return;
    ctx.save();
    ctx.globalCompositeOperation = additive ? "lighter" : "source-over";
    for (let i = 0; i < count; i++) {
      const o = i * 12;
      const x = buf[o + 0]!;
      const y = buf[o + 1]!;
      const hw = buf[o + 2]!;
      const hh = buf[o + 3]!;
      const rot = buf[o + 4]!;
      const shape = buf[o + 5]!;
      const glint = buf[o + 6]!;
      const alpha = buf[o + 7]!;
      const shade = buf[o + 11]!;
      const r = Math.min(255, Math.round((buf[o + 8]! * shade + glint * 0.8) * 255));
      const g = Math.min(255, Math.round((buf[o + 9]! * shade + glint * 0.78) * 255));
      const b = Math.min(255, Math.round((buf[o + 10]! * shade + glint * 0.72) * 255));

      ctx.save();
      ctx.translate(x, y);
      if (rot) ctx.rotate(rot);
      if (shape < 0.5) {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      } else if (shape < 1.5) {
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(0, -hh);
        ctx.lineTo(hw, 0);
        ctx.lineTo(0, hh);
        ctx.lineTo(-hw, 0);
        ctx.closePath();
        ctx.fill();
      } else if (shape < 2.5) {
        const grad = ctx.createLinearGradient(-hw, 0, hw, 0);
        grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
        grad.addColorStop(0.75, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(255,255,255,${alpha.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      } else if (shape < 3.5) {
        const rad = Math.max(1, hw);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        grad.addColorStop(0, `rgba(255,252,240,${alpha.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${r},${g},${b},${(alpha * 0.65).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const rad = Math.max(1, hw);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function renderOneFrame() {
    if (backCanvas.width !== sim.width || backCanvas.height !== sim.height) {
      backCanvas.width = sim.width;
      backCanvas.height = sim.height;
    }
    if (frontCanvas.width !== sim.width || frontCanvas.height !== sim.height) {
      frontCanvas.width = sim.width;
      frontCanvas.height = sim.height;
    }
    if (backCtx) {
      backCtx.fillStyle = "#070707";
      backCtx.fillRect(0, 0, sim.width, sim.height);
      drawBuffer(backCtx, sim.glowBackBuf, sim.glowBackCount, true);
      drawBuffer(backCtx, sim.foilBackBuf, sim.foilBackCount, false);
    }
    if (frontCtx) {
      frontCtx.clearRect(0, 0, sim.width, sim.height);
      drawBuffer(frontCtx, sim.glowFrontBuf, sim.glowFrontCount, true);
      drawBuffer(frontCtx, sim.foilFrontBuf, sim.foilFrontCount, false);
    }
  }

  function loop(now: number) {
    rafId = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    sim.step(dt, onShake);
    renderOneFrame();
    if (sim.hasActivity()) rafId = requestAnimationFrame(loop);
  }

  function wake() {
    if (disposed || rafId) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  renderOneFrame();

  return {
    setEnabled(next) {
      sim.enabled = next;
      if (!next) {
        sim.foils.length = 0;
        sim.sparks.length = 0;
        sim.flashes.length = 0;
        sim.momentum = 0;
        sim.glowBackCount = 0;
        sim.foilBackCount = 0;
        sim.glowFrontCount = 0;
        sim.foilFrontCount = 0;
        renderOneFrame();
      } else if (sim.running) {
        wake();
      }
    },
    setShakeEnabled(next) {
      sim.shakeEnabled = next;
      if (!next) {
        sim.rumbleAmp = 0;
        sim.shakeAmp = 0;
        sim.shakeZeroed = true;
        onShake?.(0, 0, 0);
      } else if (sim.running) {
        wake();
      }
    },
    setRunning(next) {
      sim.running = next;
      if (!next) sim.runElapsed = 0;
      if (sim.hasActivity()) wake();
    },
    triggerReveal() {
      if (!sim.enabled && !sim.shakeEnabled) return;
      sim.burst();
      wake();
    },
    resize(w, h, dpr) {
      sim.width = Math.max(2, Math.round(w));
      sim.height = Math.max(2, Math.round(h));
      sim.dpr = dpr;
      renderOneFrame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      onShake?.(0, 0, 0);
    },
  };
}
