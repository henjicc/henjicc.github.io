import { Check, Download, Eye, EyeOff, Plus, RefreshCw, Search, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { platform } from "~/platform";
import { Button } from "~/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/ui/dialog";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import { toast } from "~/ui/sonner";
import { Switch } from "~/ui/switch";
import { TextField } from "~/ui/text-field";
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
  PROVIDER_PRESETS,
  type ApiConfig,
  type ModelInfo,
  type ProviderPreset,
} from "./logic/api";
import { exportConfigFile, parseConfigFile } from "./logic/transfer";
import { reportSave, secureContext } from "./platform-io";
import { DEFAULT_CONFIG, newId, useKeys, useLibrary, useSettings } from "./store";

type ProbeState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; latencyMs: number; count: number }
  | { kind: "error"; message: string };

export function ConfigDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const configs = useLibrary((s) => s.configs);
  const activeId = useSettings((s) => s.activeConfigId);
  const { keys, remember } = useKeys();

  const [selectedId, setSelectedId] = useState<string>(activeId || configs[0]?.id || DEFAULT_CONFIG.id);
  const [addingPreset, setAddingPreset] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [includeKeys, setIncludeKeys] = useState(false);
  const [probe, setProbe] = useState<ProbeState>({ kind: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);

  const current = configs.find((c) => c.id === selectedId) ?? configs.find((c) => c.id === activeId) ?? configs[0];
  const currentKey = current ? (keys[current.id] ?? "") : "";
  const urlProblem = current ? checkBaseUrl(current.baseUrl, secureContext()) : null;
  const loopback = current ? isLoopbackUrl(current.baseUrl) : false;

  const filteredModels = useMemo(() => {
    const list = current?.models ?? [];
    const q = modelQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => m.id.toLowerCase().includes(q) || (m.ownedBy?.toLowerCase().includes(q) ?? false));
  }, [current?.models, modelQuery]);

  function selectProvider(id: string) {
    setSelectedId(id);
    useSettings.setState({ activeConfigId: id });
    setProbe({ kind: "idle" });
    setModelQuery("");
    setShowKey(false);
    setAddingPreset(false);
  }

  function patchProvider(id: string, patch: Partial<ApiConfig>) {
    useLibrary.setState((s) => ({
      configs: s.configs.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  }

  function addFromPreset(preset?: ProviderPreset) {
    const id = newId();
    const next: ApiConfig = preset
      ? {
          id,
          name: preset.name,
          baseUrl: preset.baseUrl,
          model: preset.defaultModel,
          models: preset.defaultModel ? [{ id: preset.defaultModel }] : [],
        }
      : {
          id,
          name: `自定义供应商 ${configs.length + 1}`,
          baseUrl: "https://api.openai.com/v1",
          model: "",
          models: [],
        };
    useLibrary.setState((s) => ({ configs: [...s.configs, next] }));
    selectProvider(id);
    toast.success(`已添加「${next.name}」`);
  }

  function removeProvider(config: ApiConfig) {
    if (configs.length <= 1) return;
    const before = { library: useLibrary.getState().configs, active: useSettings.getState().activeConfigId, keys: useKeys.getState().keys };
    const rest = before.library.filter((c) => c.id !== config.id);
    const nextKeys = { ...before.keys };
    delete nextKeys[config.id];
    useLibrary.setState({ configs: rest });
    useKeys.setState({ keys: nextKeys });
    const fallbackId = rest[0]?.id ?? "";
    if (before.active === config.id) useSettings.setState({ activeConfigId: fallbackId });
    if (selectedId === config.id) setSelectedId(fallbackId);
    toast(`已删除 ${config.name}`, {
      action: {
        label: "撤销",
        onClick: () => {
          useLibrary.setState({ configs: before.library });
          useKeys.setState({ keys: before.keys });
          useSettings.setState({ activeConfigId: before.active });
          setSelectedId(config.id);
        },
      },
    });
  }

  async function handleFetchModels() {
    if (!current) return;
    const baseUrl = normalizeBaseUrl(current.baseUrl);
    patchProvider(current.id, { baseUrl });
    const problem = checkBaseUrl(baseUrl, secureContext());
    if (problem) {
      setProbe({ kind: "error", message: ENDPOINT_MESSAGES[problem] });
      return;
    }
    const key = currentKey.trim();
    if (!key && !isLoopbackUrl(baseUrl)) {
      setProbe({ kind: "error", message: "请先填写接口密钥（本机 Ollama 等回环地址可免密钥）" });
      return;
    }
    if (key && !isValidApiKey(key)) {
      setProbe({ kind: "error", message: INVALID_KEY_MESSAGE });
      return;
    }

    setProbe({ kind: "loading" });
    try {
      const { models, latencyMs } = await fetchModels(fetch, { baseUrl }, key);
      const nextModel = current.model.trim() || models[0]?.id || "";
      patchProvider(current.id, { models, ...(nextModel && !current.model.trim() ? { model: nextModel } : {}) });
      setProbe({ kind: "ok", latencyMs, count: models.length });
      toast.success(models.length ? `连接成功 · 获取到 ${models.length} 个模型` : "连接成功（接口未返回模型列表，可手动填写模型名）");
    } catch (e) {
      const msg = describeError(e, key);
      setProbe({ kind: "error", message: msg });
      toast.error("连接或获取模型失败", { description: msg });
    }
  }

  function pinTypedModel() {
    if (!current) return;
    const id = current.model.trim();
    if (!id) return;
    const existing = current.models ?? [];
    if (existing.some((m) => m.id === id)) return;
    const next: ModelInfo[] = [{ id }, ...existing];
    patchProvider(current.id, { models: next });
    toast.success(`已将 ${id} 加入模型清单`);
  }

  function importText(text: string) {
    let imported;
    try {
      imported = parseConfigFile(text);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "导入失败");
      return;
    }
    const before = { library: useLibrary.getState().configs, active: useSettings.getState().activeConfigId, keys: useKeys.getState().keys };
    const next: ApiConfig[] = imported.map((c) => ({
      id: newId(),
      name: c.name,
      baseUrl: c.baseUrl,
      model: c.model,
      models: c.model ? [{ id: c.model }] : [],
    }));
    const nextKeys: Record<string, string> = {};
    imported.forEach((c, i) => {
      if (c.apiKey) nextKeys[next[i]!.id] = c.apiKey;
    });
    useLibrary.setState({ configs: next });
    useKeys.setState({ keys: nextKeys });
    selectProvider(next[0]!.id);
    toast.success(`已导入 ${next.length} 套配置，替换了原来的`, {
      action: {
        label: "撤销",
        onClick: () => {
          useLibrary.setState({ configs: before.library });
          useKeys.setState({ keys: before.keys });
          useSettings.setState({ activeConfigId: before.active });
          setSelectedId(before.active);
        },
      },
    });
  }

  async function exportFile() {
    const json = exportConfigFile(configs, useKeys.getState().keys, includeKeys);
    const date = new Date().toISOString().slice(0, 10);
    reportSave(await platform.saveFile(new Blob([json], { type: "application/json" }), `api-configs-${date}.json`), "已导出配置");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (next) {
          setSelectedId(activeId || configs[0]?.id || DEFAULT_CONFIG.id);
          setProbe({ kind: "idle" });
        } else {
          setAddingPreset(false);
          setShowKey(false);
          setIncludeKeys(false);
        }
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-32px)] w-[min(920px,calc(100%-24px))] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 md:h-[min(780px,calc(100dvh-56px))]"
      >
        <div className="flex items-center justify-between border-b border-line px-6 py-4 pr-14">
          <DialogTitle className="m-0">接口配置</DialogTitle>
          <span className="hidden text-micro text-ink-faint sm:inline">兼容 OpenAI 标准协议（/v1/models 与 /v1/chat/completions）</span>
        </div>

        <div className="grid min-h-0 grid-cols-1 overflow-hidden md:grid-cols-[236px_minmax(0,1fr)]">
          {/* 左侧：供应商清单 + 一键添加主流供应商 */}
          <div className="flex min-h-0 flex-col border-b border-line bg-[#0c0c0c] md:border-r md:border-b-0">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-micro font-bold tracking-[0.1em] text-ink-faint">供应商 ({configs.length})</span>
              <Button size="sm" variant="ghost" className="h-7 px-2 text-micro" onClick={() => setAddingPreset((v) => !v)}>
                <Plus aria-hidden className="size-3.5" />
                添加
              </Button>
            </div>

            {addingPreset ? (
              <div className="grid gap-1.5 border-y border-line bg-mist/60 px-3 py-2.5">
                <span className="px-1 text-[11px] font-bold text-ink-muted">选择常见 OpenAI 兼容供应商</span>
                <div className="grid grid-cols-2 gap-1">
                  {PROVIDER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => addFromPreset(p)}
                      className="focus-ring cursor-pointer rounded-xs border border-line bg-[#111111] px-2 py-1.5 text-left text-micro text-ink transition-colors hover:border-line-strong hover:bg-mist-strong"
                    >
                      <span className="block truncate font-bold">{p.name}</span>
                      <span className="block truncate text-[10px] text-ink-faint">{p.note}</span>
                    </button>
                  ))}
                </div>
                <Button size="sm" variant="ghost" className="h-7 justify-center border border-dashed border-line-strong text-micro" onClick={() => addFromPreset()}>
                  自定义空白供应商
                </Button>
              </div>
            ) : null}

            <ul aria-label="供应商列表" className="m-0 flex flex-row gap-1.5 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto md:pb-4">
              {configs.map((c) => {
                const isSelected = c.id === current?.id;
                const hasKey = Boolean((keys[c.id] ?? "").trim()) || isLoopbackUrl(c.baseUrl);
                const modelCount = c.models?.length ?? 0;
                return (
                  <li key={c.id} className="group relative flex-none">
                    <button
                      type="button"
                      onClick={() => selectProvider(c.id)}
                      className={cn(
                        "focus-ring flex w-full cursor-pointer items-center gap-2 rounded-sm border px-2.5 py-2 pr-8 text-left transition-colors duration-(--dur-quick)",
                        isSelected
                          ? "border-line-strong bg-mist-strong text-ink"
                          : "border-transparent bg-transparent text-ink-muted hover:bg-mist hover:text-ink",
                      )}
                    >
                      <i aria-hidden className={cn("size-1.5 flex-none rounded-full", hasKey ? "bg-[#34d399]" : "bg-ink-faint/60")} />
                      <span className="grid min-w-0 flex-1 gap-0.5">
                        <span className="truncate text-caption font-bold">{c.name || "未命名供应商"}</span>
                        <span className="truncate text-[11px] text-ink-faint">
                          {c.model || "未选模型"}
                          {modelCount > 0 ? ` · ${modelCount} 模型` : ""}
                        </span>
                      </span>
                    </button>
                    {configs.length > 1 && c.id !== DEFAULT_CONFIG.id ? (
                      <button
                        type="button"
                        aria-label={`删除 ${c.name}`}
                        onClick={() => removeProvider(c)}
                        className="focus-ring absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-xs border-0 bg-transparent text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 hover:bg-mist-strong hover:text-ember focus-visible:opacity-100"
                      >
                        <Trash2 aria-hidden className="size-3.5" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 右侧：当前供应商连接、密钥与模型列表 */}
          <div className="flex min-h-0 flex-col overflow-y-auto px-6 py-5">
            {current ? (
              <div className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="grid flex-none gap-3 sm:grid-cols-2">
                  <TextField
                    label="名称"
                    value={current.name}
                    placeholder="如 DeepSeek / OpenAI"
                    onChange={(v) => patchProvider(current.id, { name: v })}
                  />
                  <TextField
                    label="接口地址"
                    inputMode="url"
                    spellCheck={false}
                    placeholder="https://api.openai.com/v1"
                    value={current.baseUrl}
                    error={urlProblem && urlProblem !== "empty" ? ENDPOINT_MESSAGES[urlProblem] : undefined}
                    onChange={(v) => patchProvider(current.id, { baseUrl: v })}
                  />
                </div>

                {/* 密钥与安全记住选项（收进管理接口弹窗内部，主界面清爽无冗余） */}
                <div className="grid gap-2.5 rounded-sm border border-line bg-mist/60 p-3.5">
                  <div className="flex items-end gap-1.5">
                    <div className="min-w-0 flex-1">
                      <TextField
                        label="接口密钥"
                        type={showKey ? "text" : "password"}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={loopback ? "本机地址通常可留空" : "sk-..."}
                        value={currentKey}
                        onChange={(v) => useKeys.setState((s) => ({ keys: { ...s.keys, [current.id]: v } }))}
                      />
                    </div>
                    <IconButton
                      icon={showKey ? EyeOff : Eye}
                      label={showKey ? "隐藏密钥" : "显示密钥"}
                      size="md"
                      onClick={() => setShowKey((v) => !v)}
                      className="mb-0.5"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <Switch label="在此设备记住" checked={remember} onCheckedChange={(v) => useKeys.setState({ remember: v })} />
                    {remember ? (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          useKeys.setState({ keys: {}, remember: false });
                          toast("已清除保存的密钥");
                        }}
                      >
                        清除已保存的密钥
                      </Button>
                    ) : (
                      <span className="text-[11px] text-ink-faint">默认仅存当前页面内存，关闭即清除</span>
                    )}
                  </div>
                </div>

                {/* 模型选择 + 通过标准 /v1/models 自动获取模型列表与元信息 */}
                <div className="flex min-h-0 flex-1 flex-col gap-3">
                  <div className="flex flex-none flex-wrap items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <TextField
                        label="模型"
                        spellCheck={false}
                        placeholder="填模型名，或点右侧自动获取模型列表"
                        value={current.model}
                        onChange={(v) => patchProvider(current.id, { model: v })}
                      />
                    </div>
                    {current.model.trim() && !(current.models ?? []).some((m) => m.id === current.model.trim()) ? (
                      <Button size="sm" variant="ghost" className="mb-0.5 h-9 border border-line" onClick={pinTypedModel}>
                        加入清单
                      </Button>
                    ) : null}
                    <Button size="sm" variant="primary" className="mb-0.5 h-9" disabled={probe.kind === "loading"} onClick={() => void handleFetchModels()}>
                      <RefreshCw aria-hidden className={cn("size-3.5", probe.kind === "loading" && "animate-spin")} />
                      {probe.kind === "loading" ? "获取中…" : "测试并获取模型"}
                    </Button>
                  </div>

                  {probe.kind === "ok" ? (
                    <p className="m-0 flex flex-none items-center gap-2 text-micro text-[#34d399]">
                      <Check aria-hidden className="size-3.5" />
                      连接成功 · {probe.latencyMs} ms · 接口返回 {probe.count} 个模型
                    </p>
                  ) : probe.kind === "error" ? (
                    <p className="m-0 flex-none text-micro text-ember [overflow-wrap:anywhere]">{probe.message}</p>
                  ) : null}

                  {(current.models?.length ?? 0) > 0 ? (
                    <div className="flex min-h-[220px] flex-1 flex-col gap-2 rounded-sm border border-line bg-[#0a0a0a] p-3">
                      <div className="flex flex-none items-center gap-2 border-b border-line pb-2">
                        <Search aria-hidden className="size-3.5 flex-none text-ink-faint" />
                        <input
                          type="text"
                          aria-label="筛选模型"
                          value={modelQuery}
                          onChange={(e) => setModelQuery(e.target.value)}
                          placeholder={`在 ${current.models!.length} 个模型中搜索…`}
                          className="w-full border-0 bg-transparent text-caption text-ink placeholder:text-ink-faint outline-none"
                        />
                        <span className="flex-none font-num text-[11px] text-ink-faint tabular-nums">{filteredModels.length}</span>
                      </div>

                      <div className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto pr-1">
                        {filteredModels.length === 0 ? (
                          <p className="m-0 py-8 text-center text-micro text-ink-faint">没有匹配的模型，可直接在上方手动输入模型名</p>
                        ) : (
                          filteredModels.map((m) => {
                            const active = current.model.trim() === m.id;
                            const ctxLabel = formatContextLength(m.contextLength);
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => patchProvider(current.id, { model: m.id })}
                                className={cn(
                                  "focus-ring flex cursor-pointer items-center justify-between gap-2 rounded-xs border-0 px-2.5 py-2 text-left transition-colors",
                                  active ? "bg-ink font-bold text-ground" : "bg-transparent text-ink-muted hover:bg-mist hover:text-ink",
                                )}
                              >
                                <span className="truncate font-mono text-micro">{m.id}</span>
                                <span className="flex flex-none items-center gap-1.5">
                                  {ctxLabel ? (
                                    <span
                                      className={cn(
                                        "rounded-xs px-1.5 py-0.5 font-num text-[10px]",
                                        active ? "bg-ground/15 text-ground" : "bg-mist-strong text-ink-muted",
                                      )}
                                    >
                                      {ctxLabel}
                                    </span>
                                  ) : null}
                                  {m.ownedBy ? (
                                    <span className={cn("max-w-28 truncate text-[10px]", active ? "text-ground/75" : "text-ink-faint")}>
                                      {m.ownedBy}
                                    </span>
                                  ) : null}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid min-h-[200px] flex-1 place-items-center rounded-sm border border-dashed border-line bg-[#0a0a0a]/60 px-6 text-center">
                      <p className="m-0 max-w-80 text-caption leading-relaxed text-ink-faint">
                        点击上方「测试并获取模型」自动拉取该供应商的模型清单与上下文信息，也可以直接手动输入模型名使用。
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* 底部导入/导出栏（默认导出不含密钥） */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-[#0b0b0b] px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
              <Upload aria-hidden />
              导入
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void exportFile()}>
              <Download aria-hidden />
              导出
            </Button>
            <input
              ref={fileRef}
              type="file"
              hidden
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void f.text().then(importText);
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Switch label="导出文件包含密钥" checked={includeKeys} onCheckedChange={setIncludeKeys} />
            {includeKeys ? <span className="text-micro text-amber">明文含密钥，勿发给他人</span> : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
