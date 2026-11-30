import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import { localKey, platform } from "~/platform";
import { toolStorage } from "~/shell/tool/persist";
import { DEFAULT_MAX_TOKENS, DEFAULT_TEMPERATURE, type ApiConfig } from "./logic/api";
import type { ExportFormat } from "./logic/files";
import type { PromptTemplate } from "./logic/prompt";
import { stopProcessing, type QueueItem } from "./logic/queue";
import { createRuleStep, type RuleStep } from "./logic/rules";
import meta from "./meta";

// 模型名不预填：哪个模型能用取决于用户的接口，写死一个名字很快就会过时
export const DEFAULT_CONFIG: ApiConfig = { id: "default", name: "默认配置", baseUrl: "https://api.openai.com/v1", model: "" };
export const DEFAULT_TEMPLATE: PromptTemplate = {
  id: "default",
  name: "默认模板",
  systemPrompt: "你是一个专业的文本处理助手，请根据用户的要求处理文本内容。",
  userPrompt: "请处理以下文本内容：\n\n{content}",
};

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function defaultLocalSteps(): RuleStep[] {
  return [createRuleStep("regex", "starter-regex")];
}

type Settings = {
  activeConfigId: string;
  activeTemplateId: string;
  exportFormat: ExportFormat;
  exportSuffix: string;
  preCleanBeforeAi: boolean;
  /** 支持在左侧栏直接输入提示词，不强制必须进弹窗建模板。 */
  promptDraftSystem: string;
  promptDraftUser: string;
  temperature: number;
  maxTokens: number;
};

export const DEFAULT_SETTINGS: Settings = {
  activeConfigId: DEFAULT_CONFIG.id,
  activeTemplateId: DEFAULT_TEMPLATE.id,
  exportFormat: "txt",
  exportSuffix: "_processed",
  preCleanBeforeAi: false,
  promptDraftSystem: DEFAULT_TEMPLATE.systemPrompt,
  promptDraftUser: DEFAULT_TEMPLATE.userPrompt,
  temperature: DEFAULT_TEMPERATURE,
  maxTokens: DEFAULT_MAX_TOKENS,
};

export const useSettings = create<Settings>()(
  persist(() => ({ ...DEFAULT_SETTINGS }), {
    name: "settings",
    version: 3,
    storage: toolStorage<Settings>(meta.id, "settings"),
    merge: (persisted, current) => {
      const p = (persisted ?? {}) as Partial<Settings>;
      return {
        ...current,
        activeConfigId: typeof p.activeConfigId === "string" ? p.activeConfigId : current.activeConfigId,
        activeTemplateId: typeof p.activeTemplateId === "string" ? p.activeTemplateId : current.activeTemplateId,
        exportFormat: p.exportFormat === "keep" || p.exportFormat === "txt" || p.exportFormat === "md" ? p.exportFormat : current.exportFormat,
        exportSuffix: typeof p.exportSuffix === "string" ? p.exportSuffix : current.exportSuffix,
        preCleanBeforeAi: typeof p.preCleanBeforeAi === "boolean" ? p.preCleanBeforeAi : current.preCleanBeforeAi,
        promptDraftSystem: typeof p.promptDraftSystem === "string" ? p.promptDraftSystem : current.promptDraftSystem,
        promptDraftUser: typeof p.promptDraftUser === "string" ? p.promptDraftUser : current.promptDraftUser,
        temperature: typeof p.temperature === "number" && Number.isFinite(p.temperature) ? Math.min(2, Math.max(0, p.temperature)) : current.temperature,
        maxTokens: typeof p.maxTokens === "number" && Number.isFinite(p.maxTokens) ? Math.min(32000, Math.max(0, p.maxTokens)) : current.maxTokens,
      };
    },
  }),
);

/** 纯本地规则流水线配置，存本机随时复用。 */
type LocalRulesState = {
  steps: RuleStep[];
  activePresetId: string | null;
};

export const useLocalRules = create<LocalRulesState>()(
  persist((): LocalRulesState => ({ steps: defaultLocalSteps(), activePresetId: null }), {
    name: "local-rules",
    version: 1,
    storage: toolStorage<LocalRulesState>(meta.id, "local"),
    merge: (persisted, current) => {
      const p = (persisted ?? {}) as Partial<LocalRulesState>;
      return {
        steps: Array.isArray(p.steps) ? p.steps : current.steps,
        activePresetId: typeof p.activePresetId === "string" || p.activePresetId === null ? p.activePresetId : current.activePresetId,
      };
    },
  }),
);

/** 接口配置（不含密钥）和提示词模板。提示词可能很长，存本机。 */
type Library = { configs: ApiConfig[]; templates: PromptTemplate[] };

export const useLibrary = create<Library>()(
  persist(() => ({ configs: [DEFAULT_CONFIG], templates: [DEFAULT_TEMPLATE] }), {
    name: "library",
    version: 1,
    storage: toolStorage<Library>(meta.id, "local"),
  }),
);

type Keys = {
  /** 按配置 id 存的接口密钥。 */
  keys: Record<string, string>;
  /** 用户打开“在此设备记住”才为 true；只有这时密钥才写进存储。 */
  remember: boolean;
};

/**
 * 密钥默认只在内存里，关掉页面就没了。这一页从“记住”变成不记住时（关掉开关、清除）删掉存储里的那一份，
 * 所以关掉开关就等于把保存过的密钥删了；存储里有记录就说明上次是打开的。
 * 本来就没打开“记住”的页面改密钥时不碰存储：另一个标签页可能刚打开“记住”存了自己的密钥，删掉就等于替那边关了。
 */
function keyStorage(): PersistStorage<Keys> {
  const base = toolStorage<Keys>(meta.id, "local");
  let remembered = false;
  return {
    getItem: async (name) => {
      const value = await base.getItem(name);
      remembered = Boolean(value?.state?.remember);
      return value;
    },
    setItem: (name, value) => {
      const was = remembered;
      remembered = value.state.remember;
      if (value.state.remember) return base.setItem(name, value);
      if (was) return base.removeItem(name);
    },
    removeItem: base.removeItem,
  };
}

export const useKeys = create<Keys>()(
  persist((): Keys => ({ keys: {}, remember: false }), {
    name: "keys",
    version: 1,
    storage: keyStorage(),
  }),
);

/**
 * 多个标签页共用同一份存储，在 storage 事件里调用（只有别的标签页改动才会触发），只看密钥那一项。
 * - 这边打开了“记住”：那边关掉或清除时跟着关掉并丢掉内存里的密钥，否则这边下一次改动会把全部密钥原样写回去，
 *   等于撤销了那边的清除；那边改了密钥时以存储为准。
 * - 这边只在内存里：不跟着那边打开“记住”，也不用存储里的密钥换掉这边填的。
 */
export async function syncKeysFromStorage(event: Pick<StorageEvent, "key">): Promise<void> {
  // key 为 null 表示那边清空了整个本机存储
  if (event.key !== null && event.key !== localKey(meta.id, "keys")) return;
  if (!useKeys.getState().remember) return;
  const stored = await platform.storage.local(meta.id).get<StorageValue<Keys>>("keys");
  if (stored?.state?.remember) await useKeys.persist.rehydrate();
  else useKeys.setState({ keys: {}, remember: false });
}

/** 这一次打开的文件、当前模式和结果，只在内存里（旧版也不保存）。 */
export type BatchModeTab = "local" | "ai" | "export";
type Session = { items: QueueItem[]; running: boolean; runIds: string[]; concurrency: number; tab: BatchModeTab };

export const useSession = create<Session>()(() => ({ items: [], running: false, runIds: [], concurrency: 1, tab: "local" }));

/** 停止和离开页面共用：不再算运行中，正在处理的放回待处理。 */
export function resetRun() {
  useSession.setState((s) => ({ running: false, items: stopProcessing(s.items) }));
}

export function updateItem(id: string, patch: Partial<QueueItem>) {
  useSession.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
}

export const persistedStores = [useSettings, useLocalRules, useLibrary, useKeys] as const;
