// 随机抽取舞台动效引擎（WebGPU 直出交换链 + Canvas 2D 同源物理回退）：
// - 待机态：0% GPU 静止（纯黑暗房，零干扰、零耗电）
// - 抽取中：纤细锐利的 3D 径向加速流光丝，随时间平滑提速营造真实加速冲刺感
// - 揭晓瞬间：流光急刹，双侧礼花炮 + 中心星火引爆 500 片真实 3D 翻滚金属箔礼花（空气阻力 + 摇摆飘落 + 镜面高光闪烁）

const MAX_INSTANCES = 768;
const STREAK_COUNT = 136;
const CONFETTI_PER_CANNON = 140;
const CENTER_CHIPS = 68;
const SPARK_COUNT = 136;

// 奢华暗房金属礼花配色（香槟金 / 暖白金 / 铂金银 / 冰川天蓝 / 玫瑰箔）
const PALETTE: readonly [number, number, number][] = [
  [0.96, 0.81, 0.48], // 香槟金
  [0.99, 0.92, 0.72], // 暖白金
  [0.96, 0.97, 0.99], // 铂金银
  [0.75, 0.79, 0.84], // 拉丝银
  [0.24, 0.76, 1.0], // 冰川天蓝（品牌点缀）
  [0.97, 0.67, 0.73], // 玫瑰金箔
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

// 单一高效 Instanced 着色器：一次 draw call 渲染全部 3D 金属箔礼花、菱形箔片、星火与锐利加速流光丝
// 每实例 12 个 float（48 bytes）：
//   i0 = (cxPx, cyPx, halfWPx, halfHPx)
//   i1 = (rotRad, shape, glint, alpha)    // shape: 0=金属丝带矩形, 1=菱形箔片, 2=锐利流光丝, 3=冷焰火微粒
//   i2 = (r, g, b, shade)                 // shade: 背面略暗、正面镜面提亮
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
  // 留 1px 抗锯齿外扩边
  let px = q.x * (in.i0.z + 1.0);
  let py = q.y * (in.i0.w + 1.0);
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
    // 0: 3D 金属箔礼花矩形（精致微圆角 + 表面金属斜向光泽）
    let d = max(abs(in.local.x), abs(in.local.y));
    mask = 1.0 - smoothstep(0.84, 1.0, d);
    let sheen = 0.88 + 0.24 * (in.local.x * 0.5 + in.local.y * 0.5 + 0.5);
    col = col * sheen + vec3f(1.0, 0.98, 0.93) * (glint * 0.75);
  } else if (shape < 1.5) {
    // 1: 锐利菱形金属箔片
    let d = abs(in.local.x) + abs(in.local.y);
    mask = 1.0 - smoothstep(0.82, 1.0, d);
    col = col + vec3f(1.0, 0.98, 0.94) * (glint * 0.85);
  } else if (shape < 2.5) {
    // 2: 极细加速流光针丝（前端锐亮、尾端柔隐）
    let radial = 1.0 - smoothstep(0.0, 1.0, abs(in.local.y));
    let taper = smoothstep(-1.0, 0.45, in.local.x) * (1.0 - smoothstep(0.75, 1.0, in.local.x));
    mask = radial * radial * taper;
    col = mix(col, vec3f(1.0), smoothstep(0.1, 0.85, in.local.x) * 0.6);
  } else {
    // 3: 精致星火微粒（锐利星芒核心 + 极柔小晕）
    let r2 = dot(in.local, in.local);
    if (r2 > 1.0) { discard; }
    let core = pow(1.0 - r2, 3.5);
    mask = core;
    col = mix(col, vec3f(1.0, 0.99, 0.95), core * 0.85);
  }

  let a = clamp(mask * alpha, 0.0, 1.0);
  if (a < 0.002) { discard; }
  return vec4f(col * a, a);
}
`;

type FxCore = {
  device: GpuDeviceLike;
  format: string;
  pipeline: unknown;
  uniformBuffer: GpuBufferLike;
  instanceBuffer: GpuBufferLike;
  bindGroup: unknown;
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
    const pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: shader,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: 48,
            stepMode: "instance",
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x4" },
              { shaderLocation: 1, offset: 16, format: "float32x4" },
              { shaderLocation: 2, offset: 32, format: "float32x4" },
            ],
          },
        ],
      },
      fragment: {
        module: shader,
        entryPoint: "fs",
        targets: [
          {
            format,
            blend: {
              // 预乘 Alpha 标准混合：既保持金属箔立体遮挡质感，又能叠加细腻高光
              color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-list" },
    });

    const uniformBuffer = device.createBuffer({ size: 16, usage: 0x40 | 0x08 });
    const instanceBuffer = device.createBuffer({ size: MAX_INSTANCES * 48, usage: 0x20 | 0x08 });
    const bindGroup = device.createBindGroup({
      layout: (pipeline as { getBindGroupLayout(i: number): unknown }).getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
    });

    const core: FxCore = {
      device,
      format,
      pipeline,
      uniformBuffer,
      instanceBuffer,
      bindGroup,
      uniformF32: new Float32Array(4),
      lost: false,
    };
    coreResolved = core;
    void device.lost.then(() => {
      core.lost = true;
      core.uniformBuffer.destroy();
      core.instanceBuffer.destroy();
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
// 3D 物理礼花 & 加速流光模拟引擎（WebGPU 与 Canvas 2D 完全共享同一套物理）
// ---------------------------------------------------------------------------

type Streak = {
  angle: number;
  depth: number; // 1.0(远) -> 0.04(近)
  speed: number;
  tintIdx: number;
  thickness: number;
};

type Confetti = {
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
  shape: 0 | 1 | 3; // 0=丝带箔, 1=菱形箔, 3=星火
  color: readonly [number, number, number];
};

class CelebrationSim {
  streaks: Streak[] = [];
  particles: Confetti[] = [];
  width = 1200;
  height = 800;
  dpr = 1;
  running = false;
  enabled = true;
  /** 0 -> 1 真实引擎加速动量 */
  momentum = 0;
  /** GPU 实例上传缓冲区，零每帧 GC */
  buf = new Float32Array(MAX_INSTANCES * 12);
  count = 0;

  constructor() {
    for (let i = 0; i < STREAK_COUNT; i++) {
      this.streaks.push({
        angle: Math.random() * Math.PI * 2,
        depth: 0.08 + Math.random() * 0.92,
        speed: 0.65 + Math.random() * 1.15,
        tintIdx: i % 5 === 0 ? 4 : i % 3 === 0 ? 0 : 2,
        thickness: 0.8 + Math.random() * 0.9,
      });
    }
  }

  hasActivity(): boolean {
    return this.enabled && (this.running || this.momentum > 0.008 || this.particles.length > 0);
  }

  burst() {
    if (!this.enabled) return;
    // 瞬间急刹加速流光，强化中奖一刻的节奏反差
    this.momentum = 0;
    const w = this.width;
    const h = this.height;
    const s = Math.min(w, h) / 760;

    // 保留上限避免狂点导致超载
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }

    const launchCannon = (originX: number, originY: number, dirSign: 1 | -1) => {
      for (let i = 0; i < CONFETTI_PER_CANNON; i++) {
        // 斜向上 32° ~ 76° 扇形礼花炮口
        const spread = (32 + Math.random() * 44) * (Math.PI / 180);
        const speed = (0.95 + Math.pow(Math.random(), 0.72) * 1.45) * h;
        const isRibbon = Math.random() < 0.72;
        const sizeScale = (0.75 + Math.random() * 0.7) * Math.max(0.75, s);
        const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
        this.particles.push({
          x: originX + (Math.random() - 0.5) * 24 * s,
          y: originY + (Math.random() - 0.5) * 16 * s,
          vx: Math.cos(spread) * speed * dirSign,
          vy: -Math.sin(spread) * speed,
          rx: Math.random() * Math.PI * 2,
          ry: Math.random() * Math.PI * 2,
          rz: Math.random() * Math.PI * 2,
          vrx: (Math.random() - 0.5) * 13,
          vry: (Math.random() - 0.5) * 11,
          vrz: (Math.random() - 0.5) * 8,
          w: (isRibbon ? 6.2 + Math.random() * 5.2 : 4.2 + Math.random() * 2.8) * sizeScale,
          h: (isRibbon ? 2.4 + Math.random() * 1.6 : 4.2 + Math.random() * 2.8) * sizeScale,
          drag: 2.1 + Math.random() * 1.35,
          gravity: (240 + Math.random() * 150) * Math.max(0.8, s),
          flutterPhase: Math.random() * Math.PI * 2,
          flutterFreq: 3.5 + Math.random() * 4.5,
          flutterAmp: (38 + Math.random() * 58) * Math.max(0.8, s),
          life: 0,
          maxLife: 2.6 + Math.random() * 1.9,
          shape: isRibbon ? 0 : 1,
          color,
        });
      }
    };

    // 左右双礼花炮口齐发
    launchCannon(w * 0.04, h * 0.96, 1);
    launchCannon(w * 0.96, h * 0.96, -1);

    // 舞台中央轻盈金银箔片 + 冷焰火星火迸发
    const cx = w * 0.5;
    const cy = h * 0.44;
    for (let i = 0; i < CENTER_CHIPS; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.9) * Math.min(w, h);
      const sizeScale = (0.65 + Math.random() * 0.55) * Math.max(0.75, s);
      const color = PALETTE[Math.floor(Math.random() * PALETTE.length)]!;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 80 * s,
        y: cy + (Math.random() - 0.5) * 30 * s,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.25 * h,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 15,
        vry: (Math.random() - 0.5) * 14,
        vrz: (Math.random() - 0.5) * 9,
        w: 5.5 * sizeScale,
        h: 2.6 * sizeScale,
        drag: 2.7 + Math.random() * 1.2,
        gravity: (210 + Math.random() * 120) * Math.max(0.8, s),
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 4 + Math.random() * 4,
        flutterAmp: 34 * Math.max(0.8, s),
        life: 0,
        maxLife: 2.1 + Math.random() * 1.4,
        shape: i % 2 === 0 ? 0 : 1,
        color,
      });
    }

    for (let i = 0; i < SPARK_COUNT; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.28 + Math.pow(Math.random(), 0.7) * 1.05) * Math.min(w, h);
      const gold = i % 3 !== 0 ? PALETTE[i % 2]! : PALETTE[2]!;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 120 * s,
        y: cy + (Math.random() - 0.5) * 40 * s,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.1 * h,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        w: (1.8 + Math.random() * 2.4) * Math.max(0.8, s),
        h: (1.8 + Math.random() * 2.4) * Math.max(0.8, s),
        drag: 3.4 + Math.random() * 1.8,
        gravity: 90 * Math.max(0.8, s),
        flutterPhase: Math.random() * Math.PI * 2,
        flutterFreq: 14 + Math.random() * 12,
        flutterAmp: 0,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.85,
        shape: 3,
        color: gold,
      });
    }
  }

  step(dt: number) {
    // 1. 抽取期间真实加速曲线（0 -> 1 平滑拉满转速），停止后迅速收束
    const target = this.enabled && this.running ? 1 : 0;
    const rate = target > this.momentum ? 2.1 : 10.0;
    this.momentum += (target - this.momentum) * (1 - Math.exp(-rate * dt));
    if (this.momentum < 0.002 && !this.running) this.momentum = 0;

    let outIdx = 0;
    const buf = this.buf;
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.44;
    const maxR = Math.hypot(w * 0.6, h * 0.62);

    // 2. 抽取加速流光针丝
    if (this.enabled && this.momentum > 0.01) {
      const m = this.momentum;
      // 指数级速度感：越抽越快
      const accel = 0.25 + m * m * 2.35;
      for (const st of this.streaks) {
        st.depth -= st.speed * accel * dt;
        if (st.depth <= 0.04) {
          st.depth = 0.85 + Math.random() * 0.25;
          st.angle = Math.random() * Math.PI * 2;
        }
        const inv = 1 / st.depth;
        const radial = Math.min(maxR * 1.2, (inv - 1) * Math.min(w, h) * 0.13);
        // 中心大字正后方留出干净黑区，避免遮挡名字可读性
        const safeInner = Math.min(w, h) * 0.15;
        if (radial < safeInner || outIdx >= MAX_INSTANCES) continue;
        const len = Math.min(maxR * 0.34, (14 + radial * 0.22) * (0.35 + m * 1.55) * this.dpr);
        const px = cx + Math.cos(st.angle) * (radial + len * 0.35);
        const py = cy + Math.sin(st.angle) * (radial + len * 0.35);
        const fadeIn = Math.min(1, (radial - safeInner) / (safeInner * 1.2));
        const fadeOut = Math.max(0, 1 - radial / (maxR * 1.15));
        const alpha = fadeIn * fadeOut * m * (0.28 + 0.52 * Math.min(1, inv * 0.16));
        if (alpha < 0.01) continue;
        const col = PALETTE[st.tintIdx]!;
        const o = outIdx * 12;
        buf[o + 0] = px;
        buf[o + 1] = py;
        buf[o + 2] = len * 0.5;
        buf[o + 3] = st.thickness * this.dpr;
        buf[o + 4] = st.angle;
        buf[o + 5] = 2; // shape 2: tapered needle streak
        buf[o + 6] = 0;
        buf[o + 7] = alpha;
        buf[o + 8] = col[0];
        buf[o + 9] = col[1];
        buf[o + 10] = col[2];
        buf[o + 11] = 1;
        outIdx++;
      }
    }

    // 3. 3D 物理礼花 & 冷焰火星火
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.maxLife || p.y > h + 80 * this.dpr) {
        this.particles.splice(i, 1);
        continue;
      }

      // 空气阻力指数减速（爆出瞬间极速、半空骤然轻盈飘荡的核心物理）
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy = p.vy * damp + p.gravity * dt;

      // 箔片在空气中左右摇摆飘落
      const sway = p.flutterAmp ? Math.sin(p.life * p.flutterFreq + p.flutterPhase) * p.flutterAmp * Math.min(1, p.life * 2.5) : 0;
      p.x += (p.vx + sway) * dt;
      p.y += p.vy * dt;

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      if (outIdx >= MAX_INSTANCES) continue;
      const remain = 1 - p.life / p.maxLife;
      const alpha = p.shape === 3
        ? Math.min(1, remain * 1.4) * (0.55 + 0.45 * Math.sin(p.life * p.flutterFreq + p.flutterPhase))
        : Math.min(1, remain * 2.8);

      // 3D 翻滚投影 + 顶光镜面高光反射
      let hw = p.w;
      let hh = p.h;
      let glint = 0;
      let shade = 1;
      if (p.shape !== 3) {
        const cx3 = Math.cos(p.rx);
        const cy3 = Math.cos(p.ry);
        const normalZ = cx3 * cy3;
        hh = p.h * Math.max(0.18, Math.abs(cx3));
        hw = p.w * Math.max(0.32, 0.55 + 0.45 * Math.abs(cy3));
        const facing = Math.abs(normalZ);
        glint = Math.pow(facing, 6.0);
        shade = normalZ >= 0 ? 0.92 + 0.2 * facing : 0.62 + 0.22 * facing;
      }

      const o = outIdx * 12;
      buf[o + 0] = p.x;
      buf[o + 1] = p.y;
      buf[o + 2] = hw;
      buf[o + 3] = hh;
      buf[o + 4] = p.rz;
      buf[o + 5] = p.shape;
      buf[o + 6] = glint;
      buf[o + 7] = alpha;
      buf[o + 8] = p.color[0];
      buf[o + 9] = p.color[1];
      buf[o + 10] = p.color[2];
      buf[o + 11] = shade;
      outIdx++;
    }

    this.count = outIdx;
  }
}

export type FxController = {
  setEnabled: (enabled: boolean) => void;
  setRunning: (running: boolean) => void;
  triggerReveal: () => void;
  resize: (width: number, height: number, dpr: number) => void;
  dispose: () => void;
};

/** 绑定 WebGPU 直出动画循环；静止时自动暂停 rAF（0% GPU 占用），不可用时返回 null 走 Canvas 2D。 */
export function mountGpuFx(canvas: HTMLCanvasElement, enabled: boolean, onLost?: () => void): FxController | null {
  const core = coreResolved;
  if (!core || core.lost) return null;
  const ctx = canvas.getContext("webgpu") as GpuCanvasContextLike | null;
  if (!ctx) return null;

  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.width = Math.max(2, canvas.width || 640);
  sim.height = Math.max(2, canvas.height || 360);
  let configured = false;
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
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
      if (sim.count > 0) {
        core.device.queue.writeBuffer(core.instanceBuffer, 0, sim.buf, 0, sim.count * 12);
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
      if (sim.count > 0) {
        pass.setPipeline(core.pipeline);
        pass.setBindGroup(0, core.bindGroup);
        pass.setVertexBuffer(0, core.instanceBuffer);
        pass.draw(6, sim.count);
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
    sim.step(reduced ? rawDt * 0.45 : rawDt);
    if (!renderOneFrame()) return;
    if (sim.hasActivity()) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function wake() {
    if (disposed || rafId) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(loop);
  }

  // 初始清屏一次，随后休眠
  renderOneFrame();

  return {
    setEnabled(next) {
      sim.enabled = next;
      if (!next) {
        sim.particles.length = 0;
        sim.momentum = 0;
        sim.count = 0;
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
      if (onLost) lostListeners.delete(handleLost);
    },
  };
}

/** Canvas 2D 回退控制器：运行完全同一套 3D 物理礼花与加速流光。 */
export function mountCanvas2dFx(canvas: HTMLCanvasElement, enabled: boolean): FxController {
  const ctx = canvas.getContext("2d");
  const sim = new CelebrationSim();
  sim.enabled = enabled;
  sim.width = Math.max(2, canvas.width || 640);
  sim.height = Math.max(2, canvas.height || 360);
  let disposed = false;
  let rafId = 0;
  let lastTs = performance.now();

  function renderOneFrame() {
    if (!ctx) return;
    if (canvas.width !== sim.width || canvas.height !== sim.height) {
      canvas.width = sim.width;
      canvas.height = sim.height;
    }
    ctx.fillStyle = "#070707";
    ctx.fillRect(0, 0, sim.width, sim.height);
    const buf = sim.buf;
    for (let i = 0; i < sim.count; i++) {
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
      const r = Math.min(255, Math.round((buf[o + 8]! * shade + glint * 0.7) * 255));
      const g = Math.min(255, Math.round((buf[o + 9]! * shade + glint * 0.68) * 255));
      const b = Math.min(255, Math.round((buf[o + 10]! * shade + glint * 0.62) * 255));

      ctx.save();
      ctx.translate(x, y);
      if (rot) ctx.rotate(rot);
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      if (shape < 0.5) {
        ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
      } else if (shape < 1.5) {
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
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, hw, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function loop(now: number) {
    rafId = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    sim.step(dt);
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
        sim.particles.length = 0;
        sim.momentum = 0;
        sim.count = 0;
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
    },
  };
}
