import { BookmarkPlus, ChevronDown, RefreshCw, Settings2 } from "lucide-react";
import { useState } from "react";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";
import { Slider } from "~/ui/slider";
import { toast } from "~/ui/sonner";
import { Switch } from "~/ui/switch";
import { Textarea } from "~/ui/textarea";
import {
  checkBaseUrl,
  describeError,
  ENDPOINT_MESSAGES,
  fetchModels,
  formatContextLength,
  INVALID_KEY_MESSAGE,
  isLoopbackUrl,
  isValidApiKey,
  normalizeBaseUrl,
  type ApiConfig,
  type EndpointProblem,
} from "./logic/api";
import { hasPlaceholder, PLACEHOLDER, type PromptTemplate } from "./logic/prompt";
import { secureContext } from "./platform-io";
import { newId, useLibrary, useSession, useSettings } from "./store";

const FIELD_CLS =
  "focus-ring w-full rounded-sm border border-line bg-[#070707] px-2.5 py-1.5 text-caption text-ink placeholder:text-ink-faint transition-colors duration-(--dur-quick) focus:border-line-strong";

export function AiPanel({
  configs,
  templates,
  config,
  apiKey,
  endpointProblem,
  onOpenConfig,
  onOpenTemplate,
}: {
  configs: readonly ApiConfig[];
  templates: readonly PromptTemplate[];
  config: ApiConfig | undefined;
  apiKey: string;
  endpointProblem: EndpointProblem | null;
  onOpenConfig: () => void;
  onOpenTemplate: () => void;
}) {
  const { activeConfigId, activeTemplateId, preCleanBeforeAi, promptDraftSystem, promptDraftUser, temperature, maxTokens } = useSettings();
  const { running, concurrency } = useSession();

  const [fetchingModels, setFetchingModels] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const hasKey = Boolean(apiKey.trim()) || Boolean(config && isLoopbackUrl(config.baseUrl));
  const fetchedModels = config?.models ?? [];
  const matchedTemplate = templates.find(
    (t) => t.id === activeTemplateId && t.userPrompt === promptDraftUser && t.systemPrompt === promptDraftSystem,
  );

  function updateActiveModel(model: string) {
    if (!config) return;
    useLibrary.setState((s) => ({
      configs: s.configs.map((c) => (c.id === config.id ? { ...c, model } : c)),
    }));
  }

  async function quickFetchModels() {
    if (!config) return;
    const baseUrl = normalizeBaseUrl(config.baseUrl);
    const problem = checkBaseUrl(baseUrl, secureContext());
    if (problem) {
      toast.error(ENDPOINT_MESSAGES[problem]);
      return;
    }
    const key = apiKey.trim();
    if (!key && !isLoopbackUrl(baseUrl)) {
      toast.warning("请先在「管理接口」填写密钥", { action: { label: "去填写", onClick: onOpenConfig } });
      return;
    }
    if (key && !isValidApiKey(key)) {
      toast.error(INVALID_KEY_MESSAGE);
      return;
    }
    setFetchingModels(true);
    try {
      const { models, latencyMs } = await fetchModels(fetch, { baseUrl }, key);
      const nextModel = config.model.trim() || models[0]?.id || "";
      useLibrary.setState((s) => ({
        configs: s.configs.map((c) =>
          c.id === config.id ? { ...c, models, ...(nextModel && !c.model.trim() ? { model: nextModel } : {}) } : c,
        ),
      }));
      toast.success(models.length ? `已获取 ${models.length} 个模型（${latencyMs} ms）` : `接口已连通（${latencyMs} ms），未返回模型清单`);
    } catch (e) {
      toast.error("获取模型失败", { description: describeError(e, key) });
    } finally {
      setFetchingModels(false);
    }
  }

  function applyTemplate(id: string) {
    const picked = templates.find((t) => t.id === id);
    if (!picked) return;
    useSettings.setState({
      activeTemplateId: picked.id,
      promptDraftSystem: picked.systemPrompt,
      promptDraftUser: picked.userPrompt,
    });
  }

  function saveDraftAsTemplate() {
    const userPrompt = promptDraftUser.trim();
    if (!userPrompt) {
      toast.warning("先写一点提示词再保存");
      return;
    }
    const id = newId();
    const snippet = userPrompt.replace(PLACEHOLDER, "").replace(/\s+/g, " ").trim().slice(0, 12);
    const name = snippet || `自定义模板 ${templates.length + 1}`;
    const next: PromptTemplate = { id, name, systemPrompt: promptDraftSystem, userPrompt: promptDraftUser };
    useLibrary.setState((s) => ({ templates: [...s.templates, next] }));
    useSettings.setState({ activeTemplateId: id });
    toast.success(`已存为模板「${name}」`);
  }

  return (
    <div className="grid content-start gap-5">
      {/* 区块 1：供应商与模型（管理接口按钮对齐到右上角） */}
      <section className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-micro font-bold tracking-[0.12em] text-ink-faint">供应商与模型</h3>
          <Button size="sm" variant="ghost" className="-mr-1.5 h-7 px-2 text-micro text-ink-muted hover:text-ink" onClick={onOpenConfig}>
            <Settings2 aria-hidden className="size-3.5" />
            管理接口
          </Button>
        </div>

        <div className="grid gap-2.5 rounded-sm border border-line bg-mist p-3">
          {/* 供应商切换行 */}
          <div className="grid gap-1">
            <div className="flex items-center justify-between gap-2 text-micro text-ink-muted">
              <span>当前供应商</span>
              {hasKey ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#34d399]">
                  <i aria-hidden className="size-1.5 rounded-full bg-[#34d399]" />
                  {config && isLoopbackUrl(config.baseUrl) && !apiKey.trim() ? "本机免密钥" : "密钥已就绪"}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenConfig}
                  className="focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-xs border-0 bg-transparent p-0 text-[11px] text-amber hover:underline"
                >
                  <i aria-hidden className="size-1.5 rounded-full bg-amber" />
                  未填密钥，点此配置
                </button>
              )}
            </div>

            {configs.length > 1 ? (
              <select
                aria-label="供应商"
                value={activeConfigId}
                onChange={(e) => useSettings.setState({ activeConfigId: e.target.value })}
                className={FIELD_CLS}
              >
                {configs.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[#0e0e0e] text-ink">
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <button
                type="button"
                onClick={onOpenConfig}
                className="focus-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm border border-line bg-[#070707] px-2.5 py-1.5 text-left transition-colors hover:border-line-strong"
              >
                <span className="truncate text-caption font-bold text-ink">{config?.name ?? "默认配置"}</span>
                <span className="truncate text-[11px] text-ink-faint">{config?.baseUrl.replace(/^https?:\/\//, "")}</span>
              </button>
            )}
            {endpointProblem && endpointProblem !== "empty" ? <p className="m-0 text-micro text-ember">{ENDPOINT_MESSAGES[endpointProblem]}</p> : null}
          </div>

          {/* 模型切换 / 输入 + 一键拉取模型列表 */}
          <div className="grid gap-1">
            <div className="flex items-center justify-between gap-2 text-micro text-ink-muted">
              <label htmlFor="ai-active-model">模型</label>
              <button
                type="button"
                disabled={fetchingModels || !config}
                onClick={() => void quickFetchModels()}
                className="focus-ring inline-flex cursor-pointer items-center gap-1 rounded-xs border-0 bg-transparent p-0 text-[11px] text-ink-faint transition-colors hover:text-ink disabled:opacity-40"
              >
                <RefreshCw aria-hidden className={cn("size-3", fetchingModels && "animate-spin")} />
                {fetchingModels ? "拉取中…" : "拉取模型"}
              </button>
            </div>

            {fetchedModels.length > 0 ? (
              <select
                id="ai-active-model"
                aria-label="当前模型"
                value={config?.model ?? ""}
                onChange={(e) => updateActiveModel(e.target.value)}
                className={cn(FIELD_CLS, "font-mono")}
              >
                {config?.model && !fetchedModels.some((m) => m.id === config.model) ? (
                  <option value={config.model} className="bg-[#0e0e0e] text-ink">
                    {config.model}
                  </option>
                ) : null}
                {!config?.model ? (
                  <option value="" className="bg-[#0e0e0e] text-ink-faint">
                    请选择模型…
                  </option>
                ) : null}
                {fetchedModels.map((m) => {
                  const ctx = formatContextLength(m.contextLength);
                  return (
                    <option key={m.id} value={m.id} className="bg-[#0e0e0e] text-ink">
                      {ctx ? `${m.id} (${ctx})` : m.id}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                id="ai-active-model"
                type="text"
                spellCheck={false}
                placeholder="输入模型名，或点右上角拉取模型"
                value={config?.model ?? ""}
                onChange={(e) => updateActiveModel(e.target.value)}
                className={cn(FIELD_CLS, "font-mono")}
              />
            )}
          </div>
        </div>
      </section>

      {/* 区块 2：提示词（支持直接输入 + 一键切换模板，管理模板在右上角） */}
      <section className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="m-0 text-micro font-bold tracking-[0.12em] text-ink-faint">提示词</h3>
          <Button size="sm" variant="ghost" className="-mr-1.5 h-7 px-2 text-micro text-ink-muted hover:text-ink" onClick={onOpenTemplate}>
            <Settings2 aria-hidden className="size-3.5" />
            管理模板
          </Button>
        </div>

        <div className="grid gap-2.5 rounded-sm border border-line bg-mist p-3">
          {/* 模板快选 + 存为模板 */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="提示词模板"
              value={matchedTemplate ? matchedTemplate.id : "__custom__"}
              onChange={(e) => {
                if (e.target.value !== "__custom__") applyTemplate(e.target.value);
              }}
              className={cn(FIELD_CLS, "flex-1")}
            >
              {!matchedTemplate ? (
                <option value="__custom__" className="bg-[#0e0e0e] text-ink">
                  自定义输入（未保存）
                </option>
              ) : null}
              {templates.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#0e0e0e] text-ink">
                  模板：{t.name}
                </option>
              ))}
            </select>
            {!matchedTemplate ? (
              <Button size="sm" variant="ghost" className="h-8 flex-none border border-line px-2 text-micro" onClick={saveDraftAsTemplate} title="把当前手写提示词存为模板">
                <BookmarkPlus aria-hidden className="size-3.5" />
                存模板
              </Button>
            ) : null}
          </div>

          {/* 直接可编辑的提示词输入框 */}
          <div className="grid gap-1">
            <Textarea
              aria-label="提示词内容"
              rows={4}
              value={promptDraftUser}
              onChange={(e) => useSettings.setState({ promptDraftUser: e.target.value })}
              placeholder={`直接写处理要求，用 ${PLACEHOLDER} 标出文本位置（不写则自动拼在末尾）`}
              className="min-h-24 bg-[#070707] text-caption leading-relaxed"
            />
            {promptDraftUser.trim() && !hasPlaceholder(promptDraftUser) ? (
              <p className="m-0 text-[11px] text-ink-faint">未写 {PLACEHOLDER}，发送时会自动把文本内容拼在末尾</p>
            ) : null}
          </div>

          {/* 可折叠系统提示词 */}
          <div className="grid gap-1.5 border-t border-line/60 pt-2">
            <button
              type="button"
              aria-expanded={showSystem}
              onClick={() => setShowSystem((v) => !v)}
              className="focus-ring flex cursor-pointer items-center justify-between border-0 bg-transparent p-0 text-micro text-ink-muted hover:text-ink"
            >
              <span>系统提示词（可选）</span>
              <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", showSystem && "rotate-180")} />
            </button>
            {showSystem ? (
              <Textarea
                aria-label="系统提示词"
                rows={2}
                value={promptDraftSystem}
                onChange={(e) => useSettings.setState({ promptDraftSystem: e.target.value })}
                placeholder="设定角色或输出规范…"
                className="min-h-16 bg-[#070707] text-caption"
              />
            ) : null}
          </div>
        </div>
      </section>

      {/* 区块 3：运行与推理参数 */}
      <section className="grid gap-2">
        <h3 className="m-0 text-micro font-bold tracking-[0.12em] text-ink-faint">运行与参数</h3>

        <div className="grid gap-3 rounded-sm border border-line bg-mist p-3">
          <Switch
            label="发送前先应用本地规则清洗"
            checked={preCleanBeforeAi}
            onCheckedChange={(v) => useSettings.setState({ preCleanBeforeAi: v })}
          />

          <Slider
            label="同时处理"
            min={1}
            max={5}
            unit=" 个"
            value={concurrency}
            disabled={running}
            onValueChange={(v) => useSession.setState({ concurrency: v })}
          />

          <div className="grid gap-2.5 border-t border-line/60 pt-2.5">
            <button
              type="button"
              aria-expanded={showAdvanced}
              onClick={() => setShowAdvanced((v) => !v)}
              className="focus-ring flex cursor-pointer items-center justify-between border-0 bg-transparent p-0 text-micro text-ink-muted hover:text-ink"
            >
              <span>模型推理参数</span>
              <span className="inline-flex items-center gap-1.5 font-num text-[11px] text-ink-faint tabular-nums">
                温度 {temperature.toFixed(1)} · 上限 {maxTokens === 0 ? "自动" : maxTokens}
                <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", showAdvanced && "rotate-180")} />
              </span>
            </button>

            {showAdvanced ? (
              <div className="grid gap-3 pt-1">
                <Slider
                  label="温度 (Temperature)"
                  min={0}
                  max={2}
                  step={0.1}
                  value={temperature}
                  onValueChange={(v) => useSettings.setState({ temperature: Number(v.toFixed(1)) })}
                />
                <div className="grid gap-1">
                  <div className="flex items-center justify-between text-micro text-ink-muted">
                    <label htmlFor="ai-max-tokens">最大输出 Token（0 表示自动）</label>
                    <span className="font-num text-[11px] text-ink-faint tabular-nums">{maxTokens === 0 ? "自动" : maxTokens}</span>
                  </div>
                  <input
                    id="ai-max-tokens"
                    type="number"
                    min={0}
                    max={32000}
                    step={500}
                    value={maxTokens}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n)) useSettings.setState({ maxTokens: Math.min(32000, Math.max(0, Math.round(n))) });
                    }}
                    className={cn(FIELD_CLS, "font-num tabular-nums")}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
