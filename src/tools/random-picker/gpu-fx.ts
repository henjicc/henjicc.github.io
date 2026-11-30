// 随机抽取舞台震撼动效引擎（WebGPU 双管线直出 + Canvas 2D 同源物理回退）：
// - 待机态：0% GPU 自动休眠（纯粹深黑暗房）
// - 抽取中：高速 3D 径向加速流光针丝，转速随时间拉满
// - 揭晓瞬间：「砰！砰！砰！」三连环礼花炮（0ms 主炮强震 + 160ms 追炮中震 + 340ms 高空冠冕终爆），
//   双管线渲染：加色光学辉光层（冲击耀斑 / 射线 / 带光尾焰火星火）+ 700+ 片高饱和 3D 金属箔礼花 + 实时同步镜头震动！

const MAX_GLOW = 960;
const MAX_FOIL = 1200;
const STREAK_COUNT = 160;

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

// 共享高效 Instanced 着色器（同时服务加色光学发光管线与 3D 金属箔礼花管线）
// 每实例 12 个 float（48 bytes）：
//   i0 = (cxPx, cyPx, halfWPx, halfHPx)
//   i1 = (rotRad, shape, glint, alpha)
//        shape: 0=3D金属丝带矩形, 1=菱形箔片, 2=加速流光针丝/焰火尾迹, 3=高亮星火核心, 4=爆发柔光耀斑, 5=极细冲击波环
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
  } else if (shape < 4.5) {
    // 4: 爆发瞬间柔光耀斑（无硬边，自然指数衰减）
    let r2 = dot(in.local, in.local);
    if (r2 > 1.0) { discard; }
    mask = pow(1.0 - r2, 2.6);
    col = mix(col, vec3f(1.0, 0.98, 0.92), mask * 0.65);
  } else {
    // 5: 极细锐利冲击波光环（避免粗糊圆圈感）
    let r = length(in.local);
    if (r > 1.0) { discard; }
    mask = exp(-pow((r - 0.95) * 68.0, 2.0));
    col = mix(col, vec3f(1.0, 0.99, 0.94), 0.7);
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
  glowBuffer: GpuBufferLike;
  foilBuffer: GpuBufferLike;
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

    // 管线 1：加色光学辉光（耀斑 / 冲击波 / 射线 / 带光尾星火 / 加速流光）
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

    // 管线 2：3D 金属箔礼花（预乘 Alpha 标准混合，高光与立体遮挡兼具）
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
    const glowBuffer = device.createBuffer({ size: MAX_GLOW * 48, usage: 0x20 | 0x08 });
    const foilBuffer = device.createBuffer({ size: MAX_FOIL * 48, usage: 0x20 | 0x08 });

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
      glowBuffer,
      foilBuffer,
      glowBindGroup,
      foilBindGroup,
      uniformF32: new Float32Array(4),
      lost: false,
    };
    coreResolved = core;
    void device.lost.then(() => {
      core.lost = true;
      core.uniformBuffer.destroy();
      core.glowBuffer.destroy();
      core.foilBuffer.destroy();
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
// 「砰！砰！砰！」三连环礼花炮 + 光学耀斑 + 镜头震动物理引擎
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
  color: readonly [number, number, number];
};

type Flash = {
  x: number;
  y: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  kind: "flare" | "ring";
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
  reduced = false;
  momentum = 0;

  // 物理阻尼镜头震动（砰！砰！砰！每炮瞬冲震一下，随后弹性衰减回零）
  shakeAmp = 0;
  shakeClock = 0;
  shakeZeroed = true;

  glowBuf = new Float32Array(MAX_GLOW * 12);
  glowCount = 0;
  foilBuf = new Float32Array(MAX_FOIL * 12);
  foilCount = 0;

  constructor() {
    for (let i = 0; i < STREAK_COUNT; i++) {
      this.streaks.push({
        angle: Math.random() * Math.PI * 2,
        depth: 0.08 + Math.random() * 0.92,
        speed: 0.72 + Math.random() * 1.25,
        tintIdx: i % 5 === 0 ? 1 : i % 3 === 0 ? 0 : 5,
        thickness: 0.9 + Math.random() * 1.0,
      });
    }
  }

  hasActivity(): boolean {
    return (
      this.enabled &&
      (this.running ||
        this.momentum > 0.008 ||
        this.foils.length > 0 ||
        this.sparks.length > 0 ||
        this.flashes.length > 0 ||
        this.waves.length > 0 ||
        this.shakeAmp > 0.15)
    );
  }

  private kickShake(strengthPx: number) {
    if (this.reduced) return;
    this.shakeAmp = Math.min(20, Math.max(this.shakeAmp * 0.55, strengthPx));
    this.shakeZeroed = false;
  }

  private addFlash(x: number, y: number, maxRadius: number, maxLife: number, kind: "flare" | "ring", color: readonly [number, number, number]) {
    this.flashes.push({ x, y, maxRadius, life: 0, maxLife, kind, color });
  }

  private fireCannon(originX: number, originY: number, dirSign: 1 | -1, foilCount: number, sparkCount: number, speedMult: number) {
    const h = this.height;
    const s = Math.max(0.75, Math.min(this.width, h) / 760);

    // 炮口瞬闪耀斑
    this.addFlash(originX, originY, 170 * s, 0.28, "flare", PALETTE[0]!);

    for (let i = 0; i < foilCount; i++) {
      const spread = (28 + Math.random() * 48) * (Math.PI / 180);
      // 极速初速：瞬间“砰”地轰向舞台上空！
      const speed = (1.55 + Math.pow(Math.random(), 0.65) * 1.85) * h * speedMult;
      const isRibbon = Math.random() < 0.72;
      const sizeScale = (0.95 + Math.random() * 0.85) * s;
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
      this.foils.push({
        x: originX + (Math.random() - 0.5) * 22 * s,
        y: originY + (Math.random() - 0.5) * 18 * s,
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
        drag: 2.55 + Math.random() * 1.35,
        gravity: (250 + Math.random() * 160) * s,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 4 + Math.random() * 4.5,
        flutterAmp: (44 + Math.random() * 68) * s,
        life: 0,
        maxLife: 2.8 + Math.random() * 1.9,
        shape: isRibbon ? 0 : 1,
        color,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const spread = (24 + Math.random() * 54) * (Math.PI / 180);
      const speed = (1.7 + Math.random() * 2.1) * h * speedMult;
      const color = i % 3 === 0 ? PALETTE[0]! : i % 3 === 1 ? PALETTE[6]! : PALETTE[5]!;
      this.sparks.push({
        x: originX,
        y: originY,
        vx: Math.cos(spread) * speed * dirSign,
        vy: -Math.sin(spread) * speed,
        drag: 3.1 + Math.random() * 1.4,
        gravity: 190 * s,
        size: (2.2 + Math.random() * 2.8) * s,
        trailScale: 0.038 + Math.random() * 0.025,
        twinkleFreq: 16 + Math.random() * 14,
        twinklePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.75,
        color,
      });
    }
  }

  private fireCrownBurst(cx: number, cy: number, foilCount: number, sparkCount: number, ringRadius: number, colorHint: readonly [number, number, number]) {
    const minSide = Math.min(this.width, this.height);
    const s = Math.max(0.75, minSide / 760);

    // 中心璀璨爆发耀斑 + 极细冲击波环
    this.addFlash(cx, cy, ringRadius * 0.72, 0.42, "flare", colorHint);
    this.addFlash(cx, cy, ringRadius, 0.56, "ring", colorHint);

    for (let i = 0; i < foilCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.55 + Math.pow(Math.random(), 0.7) * 1.45) * minSide;
      const isRibbon = Math.random() < 0.65;
      const sizeScale = (0.85 + Math.random() * 0.75) * s;
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
      this.foils.push({
        x: cx + (Math.random() - 0.5) * 40 * s,
        y: cy + (Math.random() - 0.5) * 24 * s,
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
        drag: 2.8 + Math.random() * 1.3,
        gravity: (220 + Math.random() * 140) * s,
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 4 + Math.random() * 4.5,
        flutterAmp: 42 * s,
        life: 0,
        maxLife: 2.3 + Math.random() * 1.7,
        shape: isRibbon ? 0 : 1,
        color,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const spd = (0.65 + Math.pow(Math.random(), 0.62) * 1.55) * minSide;
      const color = i % 4 === 0 ? PALETTE[1]! : i % 2 === 0 ? PALETTE[0]! : PALETTE[5]!;
      this.sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        drag: 3.3 + Math.random() * 1.5,
        gravity: 120 * s,
        size: (2.3 + Math.random() * 3.0) * s,
        trailScale: 0.045 + Math.random() * 0.025,
        twinkleFreq: 18 + Math.random() * 14,
        twinklePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.72 + Math.random() * 0.85,
        color,
      });
    }
  }

  /** 引爆「砰！砰！砰！」三连环礼花演出 */
  burst() {
    if (!this.enabled) return;
    this.momentum = 0;
    this.waves.length = 0;

    // 避免高频连抽堆积超限
    if (this.foils.length > 420) this.foils.splice(0, this.foils.length - 420);
    if (this.sparks.length > 260) this.sparks.splice(0, this.sparks.length - 260);

    const w = this.width;
    const h = this.height;
    const minSide = Math.min(w, h);

    // 第 1 声「砰！」（0ms）：左右底角双主炮轰鸣 + 中央金光耀斑与星火炸裂 + 强烈镜头震动
    this.kickShake(11);
    this.fireCannon(w * 0.03, h * 0.97, 1, 145, 58, 1.05);
    this.fireCannon(w * 0.97, h * 0.97, -1, 145, 58, 1.05);
    this.fireCrownBurst(w * 0.5, h * 0.44, 65, 96, minSide * 0.58, PALETTE[0]!);

    // 第 2 声「砰！」（155ms）：中段侧翼二次追炮 + 清脆二次微震
    this.waves.push({
      delay: 0.155,
      run: () => {
        this.kickShake(6.5);
        this.fireCannon(w * 0.16, h * 0.94, 1, 95, 40, 0.95);
        this.fireCannon(w * 0.84, h * 0.94, -1, 95, 40, 0.95);
        this.addFlash(w * 0.5, h * 0.44, minSide * 0.48, 0.34, "flare", PALETTE[1]!);
      },
    });

    // 第 3 声「砰！」（325ms）：高空双冠冕终爆烟花 + 余震收官，漫天华彩飘落
    this.waves.push({
      delay: 0.325,
      run: () => {
        this.kickShake(4.8);
        this.fireCrownBurst(w * 0.32, h * 0.28, 70, 68, minSide * 0.42, PALETTE[2]!);
        this.fireCrownBurst(w * 0.68, h * 0.26, 70, 68, minSide * 0.42, PALETTE[3]!);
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

    // 2. 更新镜头阻尼震动（直接驱动舞台文字层 transform，与礼花炮同帧同步）
    if (this.shakeAmp > 0.12) {
      this.shakeClock += dt * 52;
      this.shakeAmp *= Math.exp(-10.5 * dt);
      const sx = (Math.sin(this.shakeClock * 1.17) + Math.cos(this.shakeClock * 2.31) * 0.5) * this.shakeAmp * 0.65;
      const sy = (Math.cos(this.shakeClock * 1.43) + Math.sin(this.shakeClock * 2.09) * 0.5) * this.shakeAmp * 0.65;
      const sr = Math.sin(this.shakeClock * 1.73) * (this.shakeAmp * 0.065);
      onShake?.(sx, sy, sr);
    } else if (!this.shakeZeroed) {
      this.shakeAmp = 0;
      this.shakeZeroed = true;
      onShake?.(0, 0, 0);
    }

    // 3. 抽取加速流光动量
    const target = this.enabled && this.running ? 1 : 0;
    const rate = target > this.momentum ? 2.4 : 12.0;
    this.momentum += (target - this.momentum) * (1 - Math.exp(-rate * dt));
    if (this.momentum < 0.002 && !this.running) this.momentum = 0;

    let gIdx = 0;
    let fIdx = 0;
    const gBuf = this.glowBuf;
    const fBuf = this.foilBuf;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.44;
    const maxR = Math.hypot(w * 0.6, h * 0.62);

    // 4. 爆发柔光耀斑 & 极细冲击波环（写进加色发光缓冲区）
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]!;
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.flashes.splice(i, 1);
        continue;
      }
      if (gIdx >= MAX_GLOW) continue;
      const t = fl.life / fl.maxLife;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const rad = fl.kind === "ring" ? fl.maxRadius * (0.12 + 0.95 * easeOut) : fl.maxRadius * (0.45 + 0.65 * easeOut);
      const alpha = fl.kind === "ring" ? Math.pow(1 - t, 1.9) * 0.42 : Math.pow(1 - t, 2.2) * 0.48;
      const o = gIdx * 12;
      gBuf[o + 0] = fl.x;
      gBuf[o + 1] = fl.y;
      gBuf[o + 2] = rad;
      gBuf[o + 3] = rad;
      gBuf[o + 4] = 0;
      gBuf[o + 5] = fl.kind === "ring" ? 5 : 4;
      gBuf[o + 6] = 0;
      gBuf[o + 7] = alpha;
      gBuf[o + 8] = fl.color[0];
      gBuf[o + 9] = fl.color[1];
      gBuf[o + 10] = fl.color[2];
      gBuf[o + 11] = 1;
      gIdx++;
    }

    // 5. 抽取期间的高速径向加速流光针丝（加色发光缓冲区）
    if (this.enabled && this.momentum > 0.01) {
      const m = this.momentum;
      const accel = 0.28 + m * m * 2.85;
      for (const st of this.streaks) {
        st.depth -= st.speed * accel * dt;
        if (st.depth <= 0.035) {
          st.depth = 0.85 + Math.random() * 0.25;
          st.angle = Math.random() * Math.PI * 2;
        }
        const inv = 1 / st.depth;
        const radial = Math.min(maxR * 1.2, (inv - 1) * Math.min(w, h) * 0.13);
        const safeInner = Math.min(w, h) * 0.15;
        if (radial < safeInner || gIdx >= MAX_GLOW) continue;
        const len = Math.min(maxR * 0.38, (18 + radial * 0.26) * (0.4 + m * 1.7) * this.dpr);
        const px = cx + Math.cos(st.angle) * (radial + len * 0.35);
        const py = cy + Math.sin(st.angle) * (radial + len * 0.35);
        const fadeIn = Math.min(1, (radial - safeInner) / (safeInner * 1.1));
        const fadeOut = Math.max(0, 1 - radial / (maxR * 1.15));
        const alpha = fadeIn * fadeOut * m * (0.34 + 0.58 * Math.min(1, inv * 0.17));
        if (alpha < 0.01) continue;
        const col = PALETTE[st.tintIdx]!;
        const o = gIdx * 12;
        gBuf[o + 0] = px;
        gBuf[o + 1] = py;
        gBuf[o + 2] = len * 0.5;
        gBuf[o + 3] = st.thickness * this.dpr;
        gBuf[o + 4] = st.angle;
        gBuf[o + 5] = 2;
        gBuf[o + 6] = 0;
        gBuf[o + 7] = alpha;
        gBuf[o + 8] = col[0];
        gBuf[o + 9] = col[1];
        gBuf[o + 10] = col[2];
        gBuf[o + 11] = 1;
        gIdx++;
      }
    }

    // 6. 璀璨焰火星火（核心星芒 + 速度光尾，全部走加色发光管线）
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

      // 高速运动时拖出锐利焰火光尾
      if (spd > 140 * this.dpr && gIdx < MAX_GLOW) {
        const trailLen = Math.min(95 * this.dpr, spd * sp.trailScale);
        const ang = Math.atan2(sp.vy, sp.vx);
        const o = gIdx * 12;
        gBuf[o + 0] = sp.x - Math.cos(ang) * trailLen * 0.45;
        gBuf[o + 1] = sp.y - Math.sin(ang) * trailLen * 0.45;
        gBuf[o + 2] = trailLen * 0.5;
        gBuf[o + 3] = Math.max(1.1 * this.dpr, sp.size * 0.42);
        gBuf[o + 4] = ang;
        gBuf[o + 5] = 2;
        gBuf[o + 6] = 0;
        gBuf[o + 7] = alpha * 0.82;
        gBuf[o + 8] = sp.color[0];
        gBuf[o + 9] = sp.color[1];
        gBuf[o + 10] = sp.color[2];
        gBuf[o + 11] = 1;
        gIdx++;
      }

      // 十字星芒焰火亮点
      if (gIdx < MAX_GLOW) {
        const o = gIdx * 12;
        gBuf[o + 0] = sp.x;
        gBuf[o + 1] = sp.y;
        gBuf[o + 2] = sp.size * 2.1;
        gBuf[o + 3] = sp.size * 2.1;
        gBuf[o + 4] = 0;
        gBuf[o + 5] = 3;
        gBuf[o + 6] = 0;
        gBuf[o + 7] = alpha;
        gBuf[o + 8] = sp.color[0];
        gBuf[o + 9] = sp.color[1];
        gBuf[o + 10] = sp.color[2];
        gBuf[o + 11] = 1;
        gIdx++;
      }
    }

    // 7. 3D 翻滚金属箔礼花（预乘混合管线）
    for (let i = this.foils.length - 1; i >= 0; i--) {
      const p = this.foils[i]!;
      p.life += dt;
      if (p.life >= p.maxLife || p.y > h + 90 * this.dpr) {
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

      if (fIdx >= MAX_FOIL) continue;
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

      const o = fIdx * 12;
      fBuf[o + 0] = p.x;
      fBuf[o + 1] = p.y;
      fBuf[o + 2] = hw;
      fBuf[o + 3] = hh;
      fBuf[o + 4] = p.rz;
      fBuf[o + 5] = p.shape;
      fBuf[o + 6] = glint;
      fBuf[o + 7] = alpha;
      fBuf[o + 8] = p.color[0];
      fBuf[o + 9] = p.color[1];
      fBuf[o + 10] = p.color[2];
      fBuf[o + 11] = shade;
      fIdx++;
    }

    this.glowCount = gIdx;
    this.foilCount = fIdx;
  }
}

export type FxController = {
  setEnabled: (enabled: boolean) => void;
  setRunning: (running: boolean) => void;
  triggerReveal: () => void;
  resize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
};

/** 绑定 WebGPU 双管线直出控制器；静止自动休眠 0% GPU。 */
export function mountGpuFx(canvas: HTMLCanvasElement, enabled: boolean, onShake?: ShakeCallback, onLost?: () => void): FxController | null {
  const core = coreResolved;
  if (!core || core.lost) return null;
  const ctx = canvas.getContext("webgpu") as GpuCanvasContextLike | null;
  if (!ctx) return null;

  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.reduced = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  sim.width = Math.max(2, canvas.width || 640);
  sim.height = Math.max(2, canvas.height || 360);
  let configured = false;
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  const handleLost = () => onLost?.();
  if (onLost) lostListeners.add(handleLost);

  function renderOneFrame() {
    if (!core || core.lost) return false;
    if (!configured || canvas.width !== sim.width || canvas.height !== sim.height) {
      canvas.width = sim.width;
      canvas.height = sim.height;
      ctx!.configure({ device: core.device, format: core.format, alphaMode: "premultiplied" });
      configured = true;
    }
    try {
      core.uniformF32[0] = sim.width;
      core.uniformF32[1] = sim.height;
      core.device.queue.writeBuffer(core.uniformBuffer, 0, core.uniformF32);
      if (sim.glowCount > 0) {
        core.device.queue.writeBuffer(core.glowBuffer, 0, sim.glowBuf, 0, sim.glowCount * 12);
      }
      if (sim.foilCount > 0) {
        core.device.queue.writeBuffer(core.foilBuffer, 0, sim.foilBuf, 0, sim.foilCount * 12);
      }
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
      if (sim.glowCount > 0) {
        pass.setPipeline(core.glowPipeline);
        pass.setBindGroup(0, core.glowBindGroup);
        pass.setVertexBuffer(0, core.glowBuffer);
        pass.draw(6, sim.glowCount);
      }
      if (sim.foilCount > 0) {
        pass.setPipeline(core.foilPipeline);
        pass.setBindGroup(0, core.foilBindGroup);
        pass.setVertexBuffer(0, core.foilBuffer);
        pass.draw(6, sim.foilCount);
      }
      pass.end();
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
        sim.waves.length = 0;
        sim.momentum = 0;
        sim.shakeAmp = 0;
        sim.glowCount = 0;
        sim.foilCount = 0;
        onShake?.(0, 0, 0);
        renderOneFrame();
      } else if (sim.running) {
        wake();
      }
    },
    setRunning(next) {
      sim.running = next;
      if (next && sim.enabled) wake();
      else if (sim.hasActivity()) wake();
    },
    triggerReveal() {
      if (!sim.enabled) return;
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

/** Canvas 2D 回退控制器：完整运行同一套三连环礼花炮、加色辉光与镜头震动。 */
export function mountCanvas2dFx(canvas: HTMLCanvasElement, enabled: boolean, onShake?: ShakeCallback): FxController {
  const ctx = canvas.getContext("2d");
  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.reduced = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  sim.width = Math.max(2, canvas.width || 640);
  sim.height = Math.max(2, canvas.height || 360);
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  function drawBuffer(buf: Float32Array, count: number, additive: boolean) {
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
      } else if (shape < 4.5) {
        const rad = Math.max(1, hw);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
        grad.addColorStop(0, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.5, sim.dpr * 2);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, hw * 0.92), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function renderOneFrame() {
    if (!ctx) return;
    if (canvas.width !== sim.width || canvas.height !== sim.height) {
      canvas.width = sim.width;
      canvas.height = sim.height;
    }
    ctx.fillStyle = "#070707";
    ctx.fillRect(0, 0, sim.width, sim.height);
    drawBuffer(sim.glowBuf, sim.glowCount, true);
    drawBuffer(sim.foilBuf, sim.foilCount, false);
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
        sim.waves.length = 0;
        sim.momentum = 0;
        sim.shakeAmp = 0;
        sim.glowCount = 0;
        sim.foilCount = 0;
        onShake?.(0, 0, 0);
        renderOneFrame();
      } else if (sim.running) {
        wake();
      }
    },
    setRunning(next) {
      sim.running = next;
      if (next && sim.enabled) wake();
      else if (sim.hasActivity()) wake();
    },
    triggerReveal() {
      if (!sim.enabled) return;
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
