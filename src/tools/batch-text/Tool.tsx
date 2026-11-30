import { Download, FilePlus, Play, Settings2, Square, Trash2, X } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { platform } from "~/platform";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { useStoresHydrated } from "~/shell/tool/persist";
import { ToolShell } from "~/shell/tool/ToolShell";
import { Button } from "~/ui/button";
import { FileDrop } from "~/ui/file-drop";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import { Segmented } from "~/ui/segmented";
import { Slider } from "~/ui/slider";
import { toast } from "~/ui/sonner";
import { Switch } from "~/ui/switch";
import { TextField } from "~/ui/text-field";
import { ConfigDialog } from "./ConfigDialog";
import { checkBaseUrl, describeError, ENDPOINT_MESSAGES, INVALID_KEY_MESSAGE, isAbort, isValidApiKey, requestChat, testConnection } from "./logic/api";
import { formatFileSize, isAcceptedTextFile, MAX_FILE_BYTES, previewText, resultFileName, timestamp, type ExportFormat } from "./logic/files";
import { runPool } from "./logic/pool";
import { buildMessages, hasPlaceholder } from "./logic/prompt";
import { countByStatus, missingRequirements, retryFailed, type ItemStatus, type QueueItem } from "./logic/queue";
import meta from "./meta";
import { reportSave, secureContext } from "./platform-io";
import { PreviewDialog } from "./PreviewDialog";
import {
  DEFAULT_SETTINGS,
  newId,
  persistedStores,
  resetRun,
  syncKeysFromStorage,
  updateItem,
  useKeys,
  useLibrary,
  useSession,
  useSettings,
} from "./store";
import { NO_PLACEHOLDER, TemplateDialog } from "./TemplateDialog";

const STATUS: Record<ItemStatus, { label: string; dot: string; text: string }> = {
  pending: { label: "待处理", dot: "bg-ink-faint", text: "text-ink-faint" },
  processing: { label: "处理中", dot: "bg-sky animate-pulse", text: "text-sky-text font-bold" },
  completed: { label: "完成", dot: "bg-ink", text: "text-ink font-bold" },
  error: { label: "失败", dot: "bg-ember", text: "text-ember font-bold" },
};

const MAX_MB = MAX_FILE_BYTES / 1024 / 1024;

/** 控制栏里的扁平单选列表：去掉套娃卡片框，仅以轻盈底色与圆点标识当前选中项。 */
function ChoiceList({ label, value, onValueChange, options }: { label: string; value: string; onValueChange: (id: string) => void; options: { id: string; name: string; detail: string }[] }) {
  const only = options.length === 1 && options[0]?.id === value ? options[0] : undefined;
  if (only) {
    return (
      <div aria-label={label} role="group" className="grid gap-0.5 rounded-sm bg-mist px-3 py-2 text-ink">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-ui font-bold">{only.name}</span>
          <span className="ml-auto inline-flex flex-none items-center gap-1.5 text-micro text-ink-muted">
            <i aria-hidden className="size-1.5 rounded-full bg-ink" />
            正在用
          </span>
        </span>
        <span className="truncate text-caption text-ink-muted">{only.detail}</span>
      </div>
    );
  }
  return (
    <RadioGroup.Root aria-label={label} value={value} onValueChange={onValueChange} className="grid gap-0.5">
      {options.map((o) => (
        <RadioGroup.Item
          key={o.id}
          value={o.id}
          className="focus-ring group flex cursor-pointer items-center justify-between gap-2 rounded-sm border-0 bg-transparent px-2.5 py-2 text-left text-ink-muted transition-colors duration-(--dur-quick) ease-out hover:bg-mist hover:text-ink data-[state=checked]:bg-mist-strong data-[state=checked]:text-ink"
        >
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate text-ui font-bold">{o.name}</span>
            <span className="truncate text-caption text-ink-faint">{o.detail}</span>
          </span>
          <i aria-hidden className="size-1.5 flex-none rounded-full bg-ink opacity-0 transition-opacity duration-(--dur-quick) group-data-[state=checked]:opacity-100" />
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}

function ItemRow({ item, selected, onSelect, onOpen, onDownload, onRemove, removable }: {
  item: QueueItem;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onOpen: () => void;
  onDownload: () => void;
  onRemove: () => void;
  removable: boolean;
}) {
  const status = STATUS[item.status];
  const done = item.status === "completed";
  return (
    <li className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-2 px-3 py-4 transition-colors duration-(--dur-quick) ease-out hover:bg-mist/60 @2xl:grid-cols-[20px_minmax(0,1fr)_20px_minmax(0,1fr)_auto] @2xl:gap-x-4">
      <input
        type="checkbox"
        aria-label={`选中 ${item.name}`}
        disabled={!done}
        checked={selected}
        onChange={(e) => onSelect(e.target.checked)}
        className="mt-[3px] size-4 cursor-pointer accent-ink disabled:cursor-not-allowed disabled:opacity-35"
      />
      <button type="button" onClick={onOpen} className="focus-ring grid min-w-0 cursor-pointer gap-1 rounded-xs border-0 bg-transparent p-0 text-left text-ink">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-ui font-bold">{item.name}</span>
          <span className="flex-none font-num text-micro text-ink-faint tabular-nums">{formatFileSize(item.size)}</span>
        </span>
        <span className="line-clamp-2 text-caption text-ink-muted">{previewText(item.content, 120)}</span>
      </button>
      <span aria-hidden className="hidden pt-5 text-center text-caption text-ink-faint @2xl:block">
        →
      </span>
      <div className="col-start-2 row-start-2 min-w-0 text-caption @2xl:col-start-4 @2xl:row-start-1 @2xl:pt-[22px]">
        {item.status === "error" ? (
          <p className="m-0 text-ember [overflow-wrap:anywhere]">{item.error}</p>
        ) : done ? (
          <button type="button" onClick={onOpen} className="focus-ring line-clamp-2 cursor-pointer rounded-xs border-0 bg-transparent p-0 text-left text-ink/90 hover:text-ink">
            {previewText(item.result ?? "", 120) || "（空回复）"}
          </button>
        ) : item.status === "processing" ? (
          <span className="text-ink-faint">正在生成结果…</span>
        ) : null}
      </div>
      <div className="col-start-3 row-start-1 flex items-center gap-1.5 @2xl:col-start-5">
        <span className={cn("inline-flex items-center gap-1.5 text-micro", status.text)}>
          <i aria-hidden className={cn("size-1.5 rounded-full", status.dot)} />
          <span>{status.label}</span>
        </span>
        {done ? <IconButton icon={Download} label={`下载 ${item.name} 的结果`} size="sm" onClick={onDownload} /> : null}
        {removable ? <IconButton icon={X} label={`移除 ${item.name}`} size="sm" onClick={onRemove} /> : null}
      </div>
    </li>
  );
}

// 空状态里的示例，让第一次打开的人看出这个工具做什么。只用于显示，不进队列，也不会发给接口。
const EXAMPLES: QueueItem[] = [
  {
    id: "example-1",
    name: "林间散记.txt",
    size: 3277,
    content: "清晨的雾从山谷里升起来，松针上挂着露水。我沿着溪边的小路往上走，听见远处有啄木鸟的声音。",
    status: "completed",
    result: "摘要：作者清晨沿溪进山，记下了雾、露水和鸟鸣。",
  },
  {
    id: "example-2",
    name: "虚构会议纪要.md",
    size: 5120,
    content: "# 周例会\n\n- 甲：新版封面下周交稿\n- 乙：素材整理到第三章",
    status: "completed",
    result: "待办：1. 封面下周交稿（甲）2. 素材整理到第三章（乙）",
  },
  { id: "example-3", name: "读书笔记.txt", size: 1843, content: "这是一段虚构的读书笔记，用来演示待处理的文件。", status: "pending" },
];

const noop = () => {};

export default function BatchText() {
  const ready = useStoresHydrated(persistedStores);
  const { activeConfigId, activeTemplateId, exportFormat } = useSettings();
  const { configs, templates } = useLibrary();
  const { keys, remember } = useKeys();
  const { items, running, runIds, concurrency } = useSession();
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

  // 离开页面时停下：取消还在发的请求，状态按“停止”收拾好。文件和结果在模块级的 store 里，回来时还在，不会卡在“处理中”
  useEffect(
    () => () => {
      if (!useSession.getState().running) return;
      controller.current?.abort();
      controller.current = null;
      resetRun();
    },
    [],
  );

  // 平台存储没有变更通知；storage 事件只在别的标签页改了存储时触发
  useEffect(() => {
    const onStorage = (e: StorageEvent) => void syncKeysFromStorage(e);
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function addFiles(files: File[]) {
    const textFiles = files.filter((f) => isAcceptedTextFile(f.name, f.type));
    const notText = files.length - textFiles.length;
    const tooBig = textFiles.filter((f) => f.size > MAX_FILE_BYTES);
    const accepted = textFiles.filter((f) => f.size <= MAX_FILE_BYTES);
    const skipped = [
      notText ? `${notText} 个不是文本的文件` : "",
      tooBig.length ? `${tooBig.map((f) => f.name).join("、")} 超过 ${MAX_MB} MB，一次请求放不下，先拆成小文件` : "",
    ].filter(Boolean);
    if (!accepted.length) {
      if (tooBig.length) toast.error(`没有添加：${skipped.join("；")}`);
      else if (files.length) toast.error("只能添加 .txt 和 .md 文本文件");
      return;
    }
    const added: QueueItem[] = await Promise.all(
      accepted.map(async (f) => ({ id: newId(), name: f.name, size: f.size, content: await f.text(), status: "pending" as const })),
    );
    useSession.setState((s) => ({ items: [...s.items, ...added] }));
    toast.success(`已添加 ${added.length} 个文件`, skipped.length ? { description: `跳过了${skipped.join("；")}` } : undefined);
  }

  async function start() {
    const missing = missingRequirements({ items, config, apiKey, template, secureContext: secureContext() });
    if (missing.length || !config || !template) {
      toast.warning("还不能开始", { description: missing.join("；") });
      return;
    }
    const key = apiKey.trim();
    const ac = new AbortController();
    controller.current = ac;
    const ids = items.filter((i) => i.status === "pending").map((i) => i.id);
    useSession.setState({ running: true, runIds: ids });

    await runPool(
      ids,
      async (id, signal) => {
        const item = useSession.getState().items.find((i) => i.id === id);
        if (!item || item.status !== "pending") return;
        updateItem(id, { status: "processing", error: undefined });
        try {
          const result = await requestChat(fetch, config, key, buildMessages(template, item.content), { signal });
          if (!signal.aborted) updateItem(id, { status: "completed", result });
        } catch (e) {
          if (!signal.aborted && !isAbort(e)) updateItem(id, { status: "error", error: describeError(e, key) });
        }
      },
      { concurrency, signal: ac.signal },
    );

    // 停止时 stop() 已经收拾好了状态
    if (ac.signal.aborted) return;
    controller.current = null;
    useSession.setState({ running: false });
    const finished = useSession.getState().items.filter((i) => ids.includes(i.id));
    const failed = finished.filter((i) => i.status === "error").length;
    const ok = finished.filter((i) => i.status === "completed").length;
    if (failed) toast.warning(`处理完了：成功 ${ok} 条，失败 ${failed} 条`);
    else toast.success(`处理完了：${ok} 条全部成功`);
  }

  function stop() {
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

  async function downloadZip(kind: "result" | "original") {
    const { buildZip } = await import("./logic/zip");
    const files = chosen.map((i) =>
      kind === "result" ? { name: resultFileName(i.name, exportFormat), text: i.result ?? "" } : { name: i.name, text: i.content },
    );
    const blob = new Blob([buildZip(files)], { type: "application/zip" });
    const name = `${kind === "result" ? "处理结果" : "原文"}_${timestamp(new Date())}.zip`;
    reportSave(await platform.saveFile(blob, name), `已下载 ${files.length} 个文件`);
  }

  async function downloadOne(item: QueueItem) {
    const blob = new Blob([item.result ?? ""], { type: "text/plain;charset=utf-8" });
    reportSave(await platform.saveFile(blob, resultFileName(item.name, exportFormat)), "已下载");
  }

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function removeItem(id: string) {
    // 运行中移除待处理的文件时也从这一轮里去掉，否则进度永远到不了 100%
    useSession.setState((s) => ({ items: s.items.filter((i) => i.id !== id), runIds: s.runIds.filter((r) => r !== id) }));
    toggle(id, false);
  }

  function clearAll() {
    const before = useSession.getState().items;
    useSession.setState({ items: [], runIds: [] });
    setSelected(new Set());
    toast("已清空文件", {
      action: {
        label: "撤销",
        onClick: () => {
          // 撤销时可能已经开始了新一轮：先停下，清空前的文件放回最前面，清空后新加的保留
          if (useSession.getState().running) stop();
          useSession.setState((s) => ({ items: [...before, ...s.items.filter((i) => !before.some((b) => b.id === i.id))] }));
        },
      },
    });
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

  const allChosen = completed.length > 0 && chosen.length === completed.length;
  const percent = runIds.length ? Math.round((runDone / runIds.length) * 100) : 0;

  const stage = items.length ? (
    <div {...onDrag} className="@container grid size-full grid-rows-[auto_auto_minmax(0,1fr)] gap-0 self-stretch justify-self-stretch">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
        <label className={cn("mr-1 flex cursor-pointer items-center gap-2 text-ui font-bold", !completed.length && "cursor-not-allowed text-ink-faint")}>
          <input
            type="checkbox"
            disabled={!completed.length}
            checked={allChosen}
            onChange={(e) => setSelected(e.target.checked ? new Set(completed.map((i) => i.id)) : new Set())}
            className="size-4 cursor-pointer accent-ink disabled:cursor-not-allowed disabled:opacity-35"
          />
          全选
        </label>
        <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => void downloadZip("result")}>
          <Download aria-hidden />
          下载结果{chosen.length ? `（${chosen.length}）` : ""}
        </Button>
        <Button size="sm" variant="ghost" disabled={!chosen.length} onClick={() => void downloadZip("original")}>
          下载原文
        </Button>
        {/* 窄舞台（手机）上只留图标，工具栏保持一行 */}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" className="@max-xl:w-8 @max-xl:px-0" onClick={() => fileInput.current?.click()}>
            <FilePlus aria-hidden />
            <span className="@max-xl:sr-only">添加文件</span>
          </Button>
          <Button size="sm" variant="ghost" className="@max-xl:w-8 @max-xl:px-0" disabled={running} onClick={clearAll}>
            <Trash2 aria-hidden />
            <span className="@max-xl:sr-only">清空</span>
          </Button>
        </div>
      </div>
      {running ? (
        <div className="grid gap-1.5 border-b border-line py-2.5">
          <div className="flex justify-between font-num text-timecode text-ink-muted tabular-nums">
            <span>
              处理进度 {runDone} / {runIds.length}
            </span>
            <span>{percent}%</span>
          </div>
          <div role="progressbar" aria-label="处理进度" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-[2px] overflow-hidden rounded-full bg-line">
            <div className="h-full bg-ink transition-[width] duration-(--dur-base) ease-out" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : (
        <div className="hidden grid-cols-[20px_minmax(0,1fr)_20px_minmax(0,1fr)_72px] gap-4 border-b border-line/60 px-3 py-2 text-micro font-bold tracking-[0.08em] text-ink-faint @2xl:grid">
          <span />
          <span>原文</span>
          <span />
          <span>处理结果</span>
          <span className="text-right">状态</span>
        </div>
      )}
      <ul aria-label="文件" className="m-0 grid list-none content-start divide-y divide-line overflow-auto p-0 pb-1">
        {items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            selected={selected.has(item.id)}
            onSelect={(on) => toggle(item.id, on)}
            onOpen={() => setPreviewId(item.id)}
            onDownload={() => void downloadOne(item)}
            onRemove={() => removeItem(item.id)}
            removable={item.status !== "processing"}
          />
        ))}
      </ul>
    </div>
  ) : (
    <div className="@container grid max-h-full w-full max-w-[760px] content-center gap-6 overflow-auto">
      <FileDrop
        className="w-full max-w-[520px] justify-self-center bg-transparent"
        multiple
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        title="把文本文件拖到这里"
        action="选择文件"
        formats={`TXT 和 Markdown，可以多选，单个不超过 ${MAX_MB} MB`}
        onFiles={(files) => void addFiles(files)}
      />
      <section aria-label="示例数据" className="grid gap-2 border-t border-line pt-5">
        <span className="text-micro font-bold tracking-[0.12em] text-ink-faint">示例数据</span>
        {/* inert：示例只给人看，不能点也不能用键盘选中 */}
        <ul inert className="m-0 grid list-none divide-y divide-line p-0 opacity-65">
          {EXAMPLES.map((item) => (
            <ItemRow key={item.id} item={item} selected={false} onSelect={noop} onOpen={noop} onDownload={noop} onRemove={noop} removable={false} />
          ))}
        </ul>
      </section>
    </div>
  );

  const controls = (
    <>
      <ControlGroup title="接口">
        <ChoiceList
          label="接口配置"
          value={activeConfigId}
          onValueChange={(id) => useSettings.setState({ activeConfigId: id })}
          options={configs.map((c) => ({ id: c.id, name: c.name, detail: c.model || "还没填模型" }))}
        />
        {endpointProblem && endpointProblem !== "empty" ? <p className="m-0 text-caption text-ember">{ENDPOINT_MESSAGES[endpointProblem]}</p> : null}
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setConfigOpen(true)}>
          <Settings2 aria-hidden />
          管理接口
        </Button>
        <TextField
          label="接口密钥"
          type="password"
          autoComplete="off"
          spellCheck={false}
          disabled={!config}
          value={apiKey}
          onChange={(v) => config && useKeys.setState((s) => ({ keys: { ...s.keys, [config.id]: v } }))}
        />
        <Switch label="在此设备记住" checked={remember} onCheckedChange={(v) => useKeys.setState({ remember: v })} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={testing || !config} onClick={() => void checkConnection()}>
            {testing ? "正在测试…" : "测试连接"}
          </Button>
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
          ) : null}
        </div>
      </ControlGroup>
      <ControlGroup title="提示词">
        <ChoiceList
          label="提示词模板"
          value={activeTemplateId}
          onValueChange={(id) => useSettings.setState({ activeTemplateId: id })}
          options={templates.map((t) => ({ id: t.id, name: t.name, detail: previewText(t.userPrompt, 120) }))}
        />
        {template && !hasPlaceholder(template.userPrompt) ? <p className="m-0 text-caption text-amber">{NO_PLACEHOLDER}</p> : null}
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setTemplateOpen(true)}>
          <Settings2 aria-hidden />
          管理模板
        </Button>
      </ControlGroup>
      <ControlGroup title="运行">
        <Slider
          label="同时处理"
          min={1}
          max={5}
          unit=" 个"
          value={concurrency}
          disabled={running}
          onValueChange={(v) => useSession.setState({ concurrency: v })}
        />
        <div className="grid gap-2">
          <span aria-hidden className="text-ui text-ink">
            结果文件格式
          </span>
          <Segmented<ExportFormat>
            label="结果文件格式"
            block
            value={exportFormat}
            onValueChange={(v) => useSettings.setState({ exportFormat: v })}
            options={[
              { value: "txt", label: "TXT" },
              { value: "md", label: "Markdown" },
            ]}
          />
        </div>
      </ControlGroup>
    </>
  );

  const summary = running
    ? `处理中 ${runDone}/${runIds.length} · 失败 ${counts.error}`
    : !apiKey.trim()
      ? "还没填写接口密钥"
      : [config?.name, config?.model, template?.name, `${counts.pending} 个待处理`].filter(Boolean).join(" · ");

  return (
    <>
      <ToolShell
        tool={meta}
        ready={ready}
        controls={controls}
        summary={summary}
        stage={stage}
        dragOver={dragOver}
        status={
          <>
            <span>待处理 {counts.pending}</span>
            <span>处理中 {counts.processing}</span>
            <span>完成 {counts.completed}</span>
            <span>失败 {counts.error}</span>
          </>
        }
        actions={
          counts.error && !running ? (
            <Button variant="ghost" onClick={() => useSession.setState((s) => ({ items: retryFailed(s.items) }))}>
              重试失败
            </Button>
          ) : null
        }
        primary={{ label: running ? "停止" : "开始处理", icon: running ? Square : Play, onClick: running ? stop : () => void start() }}
        onReset={() => {
          // 只恢复运行设置；配置、模板和密钥是用户的数据，不跟着清掉
          useSettings.setState({ exportFormat: DEFAULT_SETTINGS.exportFormat });
          if (!running) useSession.setState({ concurrency: 1 });
          toast("已恢复默认");
        }}
      />
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept=".txt,.md,.markdown,text/plain,text/markdown"
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <ConfigDialog open={configOpen} onOpenChange={setConfigOpen} />
      <TemplateDialog open={templateOpen} onOpenChange={setTemplateOpen} />
      <PreviewDialog item={items.find((i) => i.id === previewId) ?? null} format={exportFormat} onClose={() => setPreviewId(null)} />
    </>
  );
}
