import { Copy, Download, Play, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { platform } from "~/platform";
import { useStoresHydrated } from "~/shell/tool/persist";
import { ToolShell } from "~/shell/tool/ToolShell";
import { Button } from "~/ui/button";
import { toast } from "~/ui/sonner";
import { ConfigDialog } from "./ConfigDialog";
import { Controls, type BatchTab } from "./Controls";
import { checkBaseUrl, describeError, ENDPOINT_MESSAGES, INVALID_KEY_MESSAGE, isAbort, isValidApiKey, requestChat, testConnection } from "./logic/api";
import { ACCEPTED_TEXT_ACCEPT, isAcceptedTextFile, MAX_FILE_BYTES, resultFileName, timestamp } from "./logic/files";
import { runPool } from "./logic/pool";
import { buildMessages } from "./logic/prompt";
import { countByStatus, missingRequirements, retryFailed, type QueueItem } from "./logic/queue";
import { runPipeline, type PipelineResult } from "./logic/rules";
import meta from "./meta";
import { reportCopy, reportSave, secureContext } from "./platform-io";
import { PreviewDialog } from "./PreviewDialog";
import { BatchStage, type LocalViewMode } from "./Stage";
import {
  DEFAULT_SETTINGS,
  defaultLocalSteps,
  newId,
  persistedStores,
  resetRun,
  syncKeysFromStorage,
  updateItem,
  useKeys,
  useLibrary,
  useLocalRules,
  useSession,
  useSettings,
} from "./store";
import { TemplateDialog } from "./TemplateDialog";

const MAX_MB = MAX_FILE_BYTES / 1024 / 1024;

function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

export default function BatchText() {
  const ready = useStoresHydrated(persistedStores);
  const { activeConfigId, activeTemplateId, exportFormat, exportSuffix } = useSettings();
  const { steps } = useLocalRules();
  const { configs, templates } = useLibrary();
  const { keys } = useKeys();
  const { items, running, runIds, concurrency, tab } = useSession();
  const setTab = useCallback((next: BatchTab) => useSession.setState({ tab: next }), []);
  const [viewMode, setViewMode] = useState<LocalViewMode>("diff");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dragOver, setDragOver] = useState(false);
  const [testing, setTesting] = useState(false);

  const controller = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const config = configs.find((c) => c.id === activeConfigId);
  const template = templates.find((t) => t.id === activeTemplateId);
  const apiKey = (config && keys[config.id]) ?? "";
  const counts = useMemo(() => countByStatus(items), [items]);
  const completed = items.filter((i) => i.status === "completed");
  const chosen = completed.filter((i) => selected.has(i.id));
  const endpointProblem = config ? checkBaseUrl(config.baseUrl, secureContext()) : null;
  const runDone = items.filter((i) => runIds.includes(i.id) && (i.status === "completed" || i.status === "error")).length;

  // 纯本地规则流水线实时结果：毫秒级同步每个文件，供 Diff、预览与导出共用
  const localResults = useMemo(() => {
    const map = new Map<string, PipelineResult>();
    for (const item of items) map.set(item.id, runPipeline(item.content, steps));
    return map;
  }, [items, steps]);

  const resolvedActiveId = items.some((i) => i.id === activeId) ? activeId : (items[0]?.id ?? null);
  const activeItem = items.find((i) => i.id === resolvedActiveId) ?? null;
  const activeLocal = activeItem ? (localResults.get(activeItem.id) ?? null) : null;

  // 离开页面时停下正在发的 AI 请求，文件和结果仍留在内存 store 里
  useEffect(
    () => () => {
      if (!useSession.getState().running) return;
      controller.current?.abort();
      controller.current = null;
      resetRun();
    },
    [],
  );

  // 跨标签页同步密钥清除状态
  useEffect(() => {
    const onStorage = (e: StorageEvent) => void syncKeysFromStorage(e);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const addTextSnippet = useCallback((text: string, switchToSplit = false) => {
    const id = newId();
    const index = useSession.getState().items.length + 1;
    const name = `${text ? "粘贴片段" : "新建片段"}_${index}.txt`;
    const size = new Blob([text]).size;
    useSession.setState((s) => ({
      items: [...s.items, { id, name, size, content: text, status: "pending" }],
    }));
    setActiveId(id);
    if (switchToSplit) setViewMode("split");
    return name;
  }, []);

  // 未选中输入框时按 Ctrl+V 直接把剪贴板文本新建为一条待处理内容
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isEditableTarget(e.target) || configOpen || templateOpen || previewId !== null) return;
      const text = e.clipboardData?.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      const name = addTextSnippet(text, false);
      toast.success(`已粘贴到 ${name}`);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addTextSnippet, configOpen, templateOpen, previewId]);

  async function addFiles(files: File[]) {
    const textFiles = files.filter((f) => isAcceptedTextFile(f.name, f.type));
    const notText = files.length - textFiles.length;
    const tooBig = textFiles.filter((f) => f.size > MAX_FILE_BYTES);
    const accepted = textFiles.filter((f) => f.size <= MAX_FILE_BYTES);
    const skipped = [
      notText ? `${notText} 个不支持的文件` : "",
      tooBig.length ? `${tooBig.map((f) => f.name).join("、")} 超过 ${MAX_MB} MB，先拆成小文件` : "",
    ].filter(Boolean);
    if (!accepted.length) {
      if (tooBig.length) toast.error(`没有添加：${skipped.join("；")}`);
      else if (files.length) toast.error("仅支持 .txt / .md / .srt / .csv / .json / .log 等纯文本文件");
      return;
    }
    const added: QueueItem[] = await Promise.all(
      accepted.map(async (f) => ({ id: newId(), name: f.name, size: f.size, content: await f.text(), status: "pending" as const })),
    );
    useSession.setState((s) => ({ items: [...s.items, ...added] }));
    if (added[0]) setActiveId(added[0].id);
    toast.success(`已添加 ${added.length} 个文件`, skipped.length ? { description: `跳过了${skipped.join("；")}` } : undefined);
  }

  async function handlePasteButton() {
    const clip = await platform.readClipboardText();
    if (clip && clip.trim().length > 0) {
      const name = addTextSnippet(clip, false);
      toast.success(`已从剪贴板新建 ${name}`);
      return;
    }
    addTextSnippet("", true);
    toast("已新建空白片段，可直接输入或按 Ctrl+V 粘贴");
  }

  async function startAi() {
    const missing = missingRequirements({ items, config, apiKey, template, secureContext: secureContext() });
    if (missing.length || !config || !template) {
      toast.warning("还不能开始", { description: missing.join("；") });
      return;
    }
    const key = apiKey.trim();
    const ac = new AbortController();
    controller.current = ac;
    const ids = items.filter((i) => i.status === "pending").map((i) => i.id);
    const currentSteps = useLocalRules.getState().steps;
    const cleanFirst = useSettings.getState().preCleanBeforeAi;
    useSession.setState({ running: true, runIds: ids });

    await runPool(
      ids,
      async (id, signal) => {
        const item = useSession.getState().items.find((i) => i.id === id);
        if (!item || item.status !== "pending") return;
        updateItem(id, { status: "processing", error: undefined });
        try {
          const payload = cleanFirst ? runPipeline(item.content, currentSteps).output : item.content;
          const result = await requestChat(fetch, config, key, buildMessages(template, payload), { signal });
          if (!signal.aborted) updateItem(id, { status: "completed", result });
        } catch (e) {
          if (!signal.aborted && !isAbort(e)) updateItem(id, { status: "error", error: describeError(e, key) });
        }
      },
      { concurrency, signal: ac.signal },
    );

    if (ac.signal.aborted) return;
    controller.current = null;
    useSession.setState({ running: false });
    const finished = useSession.getState().items.filter((i) => ids.includes(i.id));
    const failed = finished.filter((i) => i.status === "error").length;
    const ok = finished.filter((i) => i.status === "completed").length;
    if (failed) toast.warning(`处理完了：成功 ${ok} 条，失败 ${failed} 条`);
    else toast.success(`处理完了：${ok} 条全部成功`);
  }

  function stopAi() {
    controller.current?.abort();
    controller.current = null;
    resetRun();
    toast("已停止，没处理完的放回了待处理");
  }

  async function checkConnection() {
    if (!config) return;
    if (endpointProblem) {
      toast.error(ENDPOINT_MESSAGES[endpointProblem]);
      return;
    }
    const key = apiKey.trim();
    if (!key) {
      toast.error("先填写接口密钥");
      return;
    }
    if (!isValidApiKey(key)) {
      toast.error(INVALID_KEY_MESSAGE);
      return;
    }
    setTesting(true);
    try {
      await testConnection(fetch, config, key);
      toast.success("连接成功");
    } catch (e) {
      toast.error("连接失败", { description: describeError(e, key) });
    } finally {
      setTesting(false);
    }
  }

  function handleSendToAi() {
    if (!items.length) return;
    const before = useSession.getState().items;
    const cleaned = before.map((item) => {
      const out = localResults.get(item.id)?.output ?? item.content;
      return { ...item, content: out, size: new Blob([out]).size, status: "pending" as const, result: undefined, error: undefined };
    });
    useSession.setState({ items: cleaned, runIds: [] });
    setTab("ai");
    toast.success(`已将 ${cleaned.length} 份本地清洗结果送入 AI 队列`, {
      action: {
        label: "撤销",
        onClick: () => {
          useSession.setState({ items: before });
          setTab("local");
        },
      },
    });
  }

  async function downloadAiZip(kind: "result" | "original") {
    const { buildZip } = await import("./logic/zip");
    const files = chosen.map((i) =>
      kind === "result" ? { name: resultFileName(i.name, exportFormat, exportSuffix), text: i.result ?? "" } : { name: i.name, text: i.content },
    );
    const blob = new Blob([buildZip(files)], { type: "application/zip" });
    const name = `${kind === "result" ? "处理结果" : "原文"}_${timestamp(new Date())}.zip`;
    reportSave(await platform.saveFile(blob, name), `已下载 ${files.length} 个文件`);
  }

  async function downloadLocalAll() {
    if (!items.length) return;
    if (items.length === 1) {
      const only = items[0]!;
      const out = localResults.get(only.id)?.output ?? only.content;
      await downloadLocalOne(only, out);
      return;
    }
    const { buildZip } = await import("./logic/zip");
    const files = items.map((i) => ({
      name: resultFileName(i.name, exportFormat, exportSuffix),
      text: localResults.get(i.id)?.output ?? i.content,
    }));
    const blob = new Blob([buildZip(files)], { type: "application/zip" });
    reportSave(await platform.saveFile(blob, `本地处理结果_${timestamp(new Date())}.zip`), `已导出 ${files.length} 个文件`);
  }

  async function downloadLocalOne(item: QueueItem, output: string) {
    const blob = new Blob([output], { type: "text/plain;charset=utf-8" });
    reportSave(await platform.saveFile(blob, resultFileName(item.name, exportFormat, exportSuffix)), "已下载");
  }

  async function downloadAiOne(item: QueueItem) {
    const blob = new Blob([item.result ?? ""], { type: "text/plain;charset=utf-8" });
    reportSave(await platform.saveFile(blob, resultFileName(item.name, exportFormat, exportSuffix)), "已下载");
  }

  async function copyCurrentLocal() {
    if (!activeItem || !activeLocal) return;
    reportCopy(await platform.copyText(activeLocal.output, null));
  }

  async function copyMergedLocal() {
    if (!items.length) return;
    const merged = items.map((i) => localResults.get(i.id)?.output ?? i.content).join("\n\n");
    reportCopy(await platform.copyText(merged, null));
  }

  function toggleSelect(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function removeItem(id: string) {
    useSession.setState((s) => ({ items: s.items.filter((i) => i.id !== id), runIds: s.runIds.filter((r) => r !== id) }));
    toggleSelect(id, false);
  }

  function clearAll() {
    const before = useSession.getState().items;
    useSession.setState({ items: [], runIds: [] });
    setSelected(new Set());
    toast("已清空文件", {
      action: {
        label: "撤销",
        onClick: () => {
          if (useSession.getState().running) stopAi();
          useSession.setState((s) => ({ items: [...before, ...s.items.filter((i) => !before.some((b) => b.id === i.id))] }));
        },
      },
    });
  }

  function handleReset() {
    if (tab === "local") {
      useLocalRules.setState({ steps: defaultLocalSteps(), activePresetId: null });
      toast("已恢复默认本地规则");
      return;
    }
    // 只恢复运行与导出设置；AI 配置、模板和密钥是用户数据，不跟着清掉
    useSettings.setState({
      exportFormat: DEFAULT_SETTINGS.exportFormat,
      exportSuffix: DEFAULT_SETTINGS.exportSuffix,
      preCleanBeforeAi: DEFAULT_SETTINGS.preCleanBeforeAi,
    });
    if (!running) useSession.setState({ concurrency: 1 });
    toast("已恢复默认");
  }

  const onDrag = {
    onDragEnter: (e: DragEvent) => {
      e.preventDefault();
      setDragOver(true);
    },
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      void addFiles(Array.from(e.dataTransfer.files));
    },
  };

  const summary =
    tab === "ai"
      ? running
        ? `处理中 ${runDone}/${runIds.length} · 失败 ${counts.error}`
        : !apiKey.trim()
          ? "AI 模式 · 还没填写接口密钥"
          : [config?.name, config?.model, template?.name, `${counts.pending} 个待处理`].filter(Boolean).join(" · ")
      : `本地规则 · ${steps.filter((s) => s.enabled).length} 条规则 · ${items.length} 份文本`;

  const primary =
    tab === "ai"
      ? {
          label: running ? "停止" : "开始处理",
          icon: running ? Square : Play,
          onClick: running ? stopAi : () => void startAi(),
        }
      : {
          label: items.length > 1 ? `导出全部 (${items.length})` : "导出结果",
          icon: Download,
          disabled: items.length === 0,
          onClick: () => void downloadLocalAll(),
        };

  const actions =
    tab === "ai" ? (
      counts.error && !running ? (
        <Button variant="ghost" size="sm" onClick={() => useSession.setState((s) => ({ items: retryFailed(s.items) }))}>
          重试失败
        </Button>
      ) : null
    ) : items.length > 0 ? (
      <Button variant="ghost" size="sm" onClick={() => void copyCurrentLocal()}>
        <Copy aria-hidden />
        复制当前结果
      </Button>
    ) : null;

  return (
    <>
      <ToolShell
        tool={meta}
        ready={ready}
        headerToolbar
        flushControls
        flushStage
        controls={
          <Controls
            tab={tab}
            onTabChange={setTab}
            stepStats={activeLocal?.stepStats ?? []}
            itemCount={items.length}
            running={running}
            configs={configs}
            templates={templates}
            config={config}
            template={template}
            apiKey={apiKey}
            endpointProblem={endpointProblem}
            testing={testing}
            onOpenConfig={() => setConfigOpen(true)}
            onOpenTemplate={() => setTemplateOpen(true)}
            onTestConnection={() => void checkConnection()}
            onSendToAi={handleSendToAi}
            onExportAllZip={() => void downloadLocalAll()}
            onCopyMerged={() => void copyMergedLocal()}
            onClearAll={clearAll}
          />
        }
        summary={summary}
        stage={
          <BatchStage
            tab={tab}
            items={items}
            localResults={localResults}
            activeId={resolvedActiveId}
            viewMode={viewMode}
            selected={selected}
            running={running}
            runDone={runDone}
            runTotal={runIds.length}
            onDrag={onDrag}
            onPickFiles={() => fileInput.current?.click()}
            onPasteText={() => void handlePasteButton()}
            onSelectActive={setActiveId}
            onViewModeChange={setViewMode}
            onEditContent={(id, content) => updateItem(id, { content, size: new Blob([content]).size })}
            onToggleSelect={toggleSelect}
            onSelectAllCompleted={(all) => setSelected(all ? new Set(completed.map((i) => i.id)) : new Set())}
            onDownloadZip={(kind) => void downloadAiZip(kind)}
            onDownloadLocalOne={(item, out) => void downloadLocalOne(item, out)}
            onDownloadAiOne={(item) => void downloadAiOne(item)}
            onOpenPreview={setPreviewId}
            onRemoveItem={removeItem}
            onClearAll={clearAll}
          />
        }
        dragOver={dragOver}
        actions={actions}
        primary={primary}
        onReset={handleReset}
      />

      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={ACCEPTED_TEXT_ACCEPT}
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <ConfigDialog open={configOpen} onOpenChange={setConfigOpen} />
      <TemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} />
      <PreviewDialog
        item={items.find((i) => i.id === previewId) ?? null}
        format={exportFormat}
        suffix={exportSuffix}
        onClose={() => setPreviewId(null)}
      />
    </>
  );
}
