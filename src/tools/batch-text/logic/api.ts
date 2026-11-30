import type { ChatMessage } from "./prompt";

export type ModelInfo = {
  id: string;
  ownedBy?: string;
  created?: number;
  contextLength?: number;
};

export type ApiConfig = {
  id: string;
  name: string;
  /** OpenAI 兼容接口的根地址，如 https://api.openai.com/v1。 */
  baseUrl: string;
  model: string;
  /** 通过 GET /models 拉取或用户收藏的常用模型列表，供左侧栏快速切换。 */
  models?: ModelInfo[];
};

export type ProviderPreset = {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  note: string;
};

/** 常见 OpenAI 标准兼容供应商预设（地址均走标准 /v1 或兼容路径）。 */
export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat", note: "官方 API" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini", note: "官方标准接口" },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-4o-mini", note: "多模型聚合" },
  { id: "siliconflow", name: "硅基流动", baseUrl: "https://api.siliconflow.cn/v1", defaultModel: "Qwen/Qwen2.5-72B-Instruct", note: "国内高速中转" },
  { id: "zhipu", name: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", defaultModel: "glm-4-flash", note: "OpenAI 兼容" },
  { id: "moonshot", name: "月之暗面 Kimi", baseUrl: "https://api.moonshot.cn/v1", defaultModel: "moonshot-v1-8k", note: "长文本擅长" },
  { id: "dashscope", name: "通义千问", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", defaultModel: "qwen-plus", note: "阿里云兼容模式" },
  { id: "ollama", name: "Ollama 本地", baseUrl: "http://localhost:11434/v1", defaultModel: "", note: "免密钥本地跑" },
];

export const DEFAULT_TEMPERATURE = 0.7;
export const DEFAULT_MAX_TOKENS = 4000;

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export type EndpointProblem = "empty" | "invalid" | "insecure";

export const ENDPOINT_MESSAGES: Record<EndpointProblem, string> = {
  empty: "接口地址还没填",
  invalid: "接口地址要以 https:// 开头",
  insecure:
    "浏览器会拦下这个网页对 HTTP 地址的请求，请换成 HTTPS 地址。本机服务可以用 http://localhost 或 http://127.0.0.1，Chrome 和 Firefox 能用，Safari 可能仍会拦下",
};

/** 浏览器当作“可信来源”的回环地址：localhost 及其子域、整个 127.0.0.0/8、[::1]。URL 已经把 127.1 这类简写规范成四段。 */
export function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

export function isLoopbackUrl(url: string): boolean {
  try {
    return isLoopbackHost(new URL(normalizeBaseUrl(url)).hostname);
  } catch {
    return false;
  }
}

/**
 * 安全上下文（HTTPS 页面）请求 HTTP 地址属于混合内容，浏览器直接拦下，请求根本发不出去。
 * 回环地址例外：Chrome 和 Firefox 把它当作可信来源放行。Safari 对 http://localhost 的处理没能核实，所以提示里不打包票。
 */
export function checkBaseUrl(url: string, secureContext: boolean): EndpointProblem | null {
  const value = normalizeBaseUrl(url);
  if (!value) return "empty";
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return "invalid";
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "invalid";
  if (parsed.protocol === "http:" && secureContext && !isLoopbackHost(parsed.hostname)) return "insecure";
  return null;
}

/**
 * 请求头只能放可见的 ASCII 字符。密钥里混进空格、换行或全角字符时 fetch 直接抛 TypeError，
 * 界面上只会显示成“连不上接口”，所以发请求前先查。
 */
export function isValidApiKey(key: string): boolean {
  return /^[\x21-\x7e]+$/.test(key);
}

export const INVALID_KEY_MESSAGE = "接口密钥里有空格、中文或其他不能用的字符，检查是不是复制多了";

/** 接口报错时可能把收到的密钥原样写进错误信息，显示前把它遮住。 */
export function redactKey(text: string, apiKey: string): string {
  const key = apiKey.trim();
  return key ? text.replaceAll(key, "***") : text;
}

function headers(apiKey: string): HeadersInit {
  const trimmed = apiKey.trim();
  return trimmed
    ? { Authorization: `Bearer ${trimmed}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
  }
}

async function errorDetail(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: unknown } | string; message?: unknown };
    const msg = typeof body.error === "string" ? body.error : (body.error?.message ?? body.message);
    return typeof msg === "string" ? msg.slice(0, 300) : "";
  } catch {
    return "";
  }
}

type Fetch = typeof fetch;

/** 对话请求最长等 2 分钟：长文本生成通常在这之内，接口卡住时不让这个文件一直占着并发名额。 */
export const CHAT_TIMEOUT_MS = 120_000;
const TEST_TIMEOUT_MS = 20_000;

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`接口 ${Math.round(ms / 1000)} 秒没有回复，已放弃`);
    this.name = "TimeoutError";
  }
}

export function combineSignals(
  signals: AbortSignal[],
  any: ((signals: AbortSignal[]) => AbortSignal) | null = AbortSignal.any?.bind(AbortSignal) ?? null,
): { signal: AbortSignal; dispose: () => void } {
  if (any) return { signal: any(signals), dispose: () => {} };
  const controller = new AbortController();
  const dispose = () => {
    for (const s of signals) s.removeEventListener("abort", onAbort);
  };
  function onAbort(this: AbortSignal) {
    dispose();
    controller.abort(this.reason);
  }
  const already = signals.find((s) => s.aborted);
  if (already) {
    controller.abort(already.reason);
  } else {
    for (const s of signals) s.addEventListener("abort", onAbort);
  }
  return { signal: controller.signal, dispose };
}

async function withTimeout<T>(ms: number, signal: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const timeout = AbortSignal.timeout(ms);
  const combined = signal ? combineSignals([signal, timeout]) : { signal: timeout, dispose: () => {} };
  try {
    return await run(combined.signal);
  } catch (e) {
    if (timeout.aborted && !signal?.aborted) throw new TimeoutError(ms);
    throw e;
  } finally {
    combined.dispose();
  }
}

export type ChatUsage = {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  durationMs: number;
  model?: string;
};

export type ChatOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
  temperature?: number;
  /** 传 0 表示不限制，不往请求体里写 max_tokens（兼容部分推理模型）。 */
  maxTokens?: number;
};

/** 完整版对话请求：返回回复文本与标准 OpenAI usage / 耗时元信息。 */
export async function requestChatWithMeta(
  fetchFn: Fetch,
  config: Pick<ApiConfig, "baseUrl" | "model">,
  apiKey: string,
  messages: ChatMessage[],
  { signal, timeoutMs = CHAT_TIMEOUT_MS, temperature = DEFAULT_TEMPERATURE, maxTokens = DEFAULT_MAX_TOKENS }: ChatOptions = {},
): Promise<{ content: string; usage: ChatUsage }> {
  const startedAt = performance.now();
  return withTimeout(timeoutMs, signal, async (combined) => {
    const body: Record<string, unknown> = {
      model: config.model.trim(),
      messages,
      temperature,
    };
    if (maxTokens > 0) body.max_tokens = maxTokens;

    const res = await fetchFn(`${normalizeBaseUrl(config.baseUrl)}/chat/completions`, {
      method: "POST",
      headers: headers(apiKey),
      body: JSON.stringify(body),
      signal: combined,
    });
    if (!res.ok) throw new ApiError(res.status, await errorDetail(res));
    let data: {
      model?: unknown;
      choices?: { message?: { content?: unknown } }[];
      usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
    };
    try {
      data = (await res.json()) as typeof data;
    } catch (e) {
      if (combined.aborted) throw e;
      throw new Error("接口返回的不是 JSON，检查接口地址是不是写到了 /v1 这一级", { cause: e });
    }
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("接口返回的内容里没有找到回复");
    const u = data.usage;
    const usage: ChatUsage = {
      durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
      model: typeof data.model === "string" ? data.model : undefined,
      promptTokens: typeof u?.prompt_tokens === "number" ? u.prompt_tokens : undefined,
      completionTokens: typeof u?.completion_tokens === "number" ? u.completion_tokens : undefined,
      totalTokens: typeof u?.total_tokens === "number" ? u.total_tokens : undefined,
    };
    return { content, usage };
  });
}

/** 简化版对话请求（保持旧签名兼容）。 */
export async function requestChat(
  fetchFn: Fetch,
  config: Pick<ApiConfig, "baseUrl" | "model">,
  apiKey: string,
  messages: ChatMessage[],
  options: ChatOptions = {},
): Promise<string> {
  const { content } = await requestChatWithMeta(fetchFn, config, apiKey, messages, options);
  return content;
}

function parseRawModels(raw: unknown): ModelInfo[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object"
      ? Array.isArray((raw as { data?: unknown }).data)
        ? (raw as { data: unknown[] }).data
        : Array.isArray((raw as { models?: unknown }).models)
          ? (raw as { models: unknown[] }).models
          : []
      : [];

  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : typeof rec.name === "string" ? rec.name.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const ownedBy = typeof rec.owned_by === "string" && rec.owned_by.trim() ? rec.owned_by.trim() : undefined;
    const created = typeof rec.created === "number" && Number.isFinite(rec.created) && rec.created > 0 ? rec.created : undefined;
    const ctxCandidates = [rec.context_length, rec.context_window, rec.max_context_length, rec.max_model_len];
    const contextLength = ctxCandidates.find((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
    models.push({ id, ...(ownedBy ? { ownedBy } : {}), ...(created ? { created } : {}), ...(contextLength ? { contextLength } : {}) });
  }
  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}

/** 调用标准 OpenAI GET /models 接口，返回模型清单、元信息与实测延迟。 */
export async function fetchModels(
  fetchFn: Fetch,
  config: Pick<ApiConfig, "baseUrl">,
  apiKey: string,
  timeoutMs = TEST_TIMEOUT_MS,
): Promise<{ models: ModelInfo[]; latencyMs: number }> {
  const startedAt = performance.now();
  return withTimeout(timeoutMs, undefined, async (signal) => {
    const res = await fetchFn(`${normalizeBaseUrl(config.baseUrl)}/models`, {
      method: "GET",
      headers: headers(apiKey),
      signal,
    });
    if (!res.ok) throw new ApiError(res.status, await errorDetail(res));
    const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
    try {
      const body = (await res.json()) as unknown;
      return { models: parseRawModels(body), latencyMs };
    } catch {
      return { models: [], latencyMs };
    }
  });
}

/** 测试连接：GET /models 返回 2xx 就算通。 */
export async function testConnection(
  fetchFn: Fetch,
  config: Pick<ApiConfig, "baseUrl">,
  apiKey: string,
  timeoutMs = TEST_TIMEOUT_MS,
): Promise<void> {
  await fetchModels(fetchFn, config, apiKey, timeoutMs);
}

export function formatContextLength(n: number | undefined): string {
  if (!n) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** 给用户看的失败原因。传入 apiKey 时把错误里出现的密钥遮住。 */
export function describeError(error: unknown, apiKey = ""): string {
  return redactKey(errorText(error), apiKey);
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    const hint =
      error.status === 401 || error.status === 403
        ? "密钥不对或没有权限"
        : error.status === 404
          ? "接口地址或模型名不对"
          : error.status === 429
            ? "请求太频繁或额度用完了"
            : "";
    const parts = [hint, error.message].filter(Boolean).join("：");
    return `接口返回 ${error.status}${parts ? `，${parts}` : ""}`;
  }
  if (error instanceof TypeError) return "连不上接口。检查地址和网络；也可能是这个服务不允许从浏览器直接访问";
  if (error instanceof Error && error.message) return error.message;
  return "处理失败";
}
