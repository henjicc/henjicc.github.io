import { ClipboardPaste, Download, FilePlus, Plus, Trash2, Upload, X } from "lucide-react";
import { useMemo, type DragEvent } from "react";
import { Button } from "~/ui/button";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import type { BatchTab } from "./Controls";
import { formatFileSize, MAX_FILE_BYTES, previewText } from "./logic/files";
import type { ItemStatus, QueueItem } from "./logic/queue";
import { computeDiff, type PipelineResult } from "./logic/rules";

export type LocalViewMode = "diff" | "split" | "result" | "queue";

const MAX_MB = MAX_FILE_BYTES / 1024 / 1024;

const STATUS: Record<ItemStatus, { label: string; dot: string; text: string }> = {
  pending: { label: "待处理", dot: "bg-ink-faint", text: "text-ink-faint" },
  processing: { label: "处理中", dot: "bg-sky animate-pulse", text: "text-sky-text font-bold" },
  completed: { label: "完成", dot: "bg-ink", text: "text-ink font-bold" },
  error: { label: "失败", dot: "bg-ember", text: "text-ember font-bold" },
};

const VIEW_TABS: readonly { id: LocalViewMode; label: string }[] = [
  { id: "diff", label: "差异高亮" },
  { id: "split", label: "左右对照" },
  { id: "result", label: "纯结果" },
  { id: "queue", label: "批量列表" },
];

function AiItemRow({
  item,
  selected,
  onSelect,
  onOpen,
  onDownload,
  onRemove,
  removable,
}: {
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
          <div className="grid gap-1">
            <button type="button" onClick={onOpen} className="focus-ring line-clamp-2 cursor-pointer rounded-xs border-0 bg-transparent p-0 text-left text-ink/90 hover:text-ink">
              {previewText(item.result ?? "", 120) || "（空回复）"}
            </button>
            {item.usage ? (
              <span className="font-num text-[11px] text-ink-faint tabular-nums">
                {item.usage.totalTokens ? `${item.usage.totalTokens} tokens · ` : ""}
                {(item.usage.durationMs / 1000).toFixed(1)}s
              </span>
            ) : null}
          </div>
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

function DiffView({ before, after }: { before: string; after: string }) {
  const { rows, truncated } = useMemo(() => computeDiff(before, after), [before, after]);
  return (
    <div className="mx-auto grid max-w-[980px] gap-0.5 font-sans text-[14px] leading-[1.85] break-words whitespace-pre-wrap">
      {rows.map((row, idx) => (
        <div
          key={idx}
          className={cn(
            "grid grid-cols-[36px_minmax(0,1fr)] gap-3 rounded-xs px-2.5 py-0.5",
            row.kind === "del" && "bg-[#fb7185]/8",
            row.kind === "add" && "bg-[#34d399]/8",
            row.kind === "mod" && "bg-sky/6",
          )}
        >
          <span className="select-none text-right font-num text-micro text-ink-faint/70 tabular-nums">
            {row.kind === "del" ? "-" : row.lineNo}
          </span>
          <span className="min-w-0 text-ink">
            {row.kind === "same" ? (
              row.text || "\u00A0"
            ) : row.kind === "del" ? (
              <del className="rounded-xs bg-[#fb7185]/16 px-1 text-[#fb7185] line-through">{row.text || "↵ 空行"}</del>
            ) : row.kind === "add" ? (
              <ins className="rounded-xs bg-[#34d399]/16 px-1 text-[#34d399] no-underline">{row.text || "↵ 空行"}</ins>
            ) : (
              <>
                {row.seg.prefix}
                {row.seg.removed ? <del className="rounded-xs bg-[#fb7185]/16 px-1 text-[#fb7185] line-through">{row.seg.removed}</del> : null}
                {row.seg.added ? <ins className="rounded-xs bg-[#34d399]/16 px-1 text-[#34d399] no-underline">{row.seg.added}</ins> : null}
                {row.seg.suffix}
              </>
            )}
          </span>
        </div>
      ))}
      {truncated ? (
        <p className="m-0 pt-3 text-center font-sans text-micro text-ink-faint">文件较长，差异视图仅展示前 800 行；完整结果可直接导出或切换「纯结果」查看</p>
      ) : null}
    </div>
  );
}

export function BatchStage({
  tab,
  items,
  localResults,
  activeId,
  viewMode,
  selected,
  running,
  runDone,
  runTotal,
  onDrag,
  onPickFiles,
  onPasteText,
  onSelectActive,
  onViewModeChange,
  onEditContent,
  onToggleSelect,
  onSelectAllCompleted,
  onDownloadZip,
  onDownloadLocalOne,
  onDownloadAiOne,
  onOpenPreview,
  onRemoveItem,
  onClearAll,
}: {
  tab: BatchTab;
  items: readonly QueueItem[];
  localResults: ReadonlyMap<string, PipelineResult>;
  activeId: string | null;
  viewMode: LocalViewMode;
  selected: ReadonlySet<string>;
  running: boolean;
  runDone: number;
  runTotal: number;
  onDrag: {
    onDragEnter: (e: DragEvent) => void;
    onDragOver: (e: DragEvent) => void;
    onDragLeave: (e: DragEvent) => void;
    onDrop: (e: DragEvent) => void;
  };
  onPickFiles: () => void;
  onPasteText: () => void;
  onSelectActive: (id: string) => void;
  onViewModeChange: (mode: LocalViewMode) => void;
  onEditContent: (id: string, nextContent: string) => void;
  onToggleSelect: (id: string, on: boolean) => void;
  onSelectAllCompleted: (all: boolean) => void;
  onDownloadZip: (kind: "result" | "original") => void;
  onDownloadLocalOne: (item: QueueItem, output: string) => void;
  onDownloadAiOne: (item: QueueItem) => void;
  onOpenPreview: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
}) {
  const completed = items.filter((i) => i.status === "completed");
  const chosenCount = completed.filter((i) => selected.has(i.id)).length;
  const allChosen = completed.length > 0 && chosenCount === completed.length;
  const percent = runTotal ? Math.round((runDone / runTotal) * 100) : 0;

  if (items.length === 0) {
    return (
      <div {...onDrag} className="grid size-full place-items-center px-6 py-10">
        <div className="grid max-w-[460px] justify-items-center gap-4 text-center">
          <h2 className="m-0 text-[20px] font-bold tracking-[-0.01em] text-ink">拖入文本文件，或直接粘贴文字</h2>
          <p className="m-0 text-caption leading-relaxed text-ink-muted">
            支持 .txt / .md / .srt / .csv / .json / .log 等多选导入（单个 ≤ {MAX_MB} MB）；也可以直接按 Ctrl+V 粘贴一段文字立即开始清洗。
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Button variant="primary" size="md" onClick={onPickFiles}>
              <Upload aria-hidden />
              打开文件
            </Button>
            <Button variant="ghost" size="md" onClick={onPasteText} className="border border-line bg-mist text-ink hover:bg-mist-strong">
              <ClipboardPaste aria-hidden />
              粘贴文本
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // AI 处理分页：保留完整并发队列工作流、进度条、全选导出与 Markdown 预览弹窗
  if (tab === "ai") {
    return (
      <div {...onDrag} className="@container grid size-full grid-rows-[auto_auto_minmax(0,1fr)] self-stretch justify-self-stretch px-6 py-5 lg:px-8">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line pb-3">
          <label className={cn("mr-1 flex cursor-pointer items-center gap-2 text-ui font-bold", !completed.length && "cursor-not-allowed text-ink-faint")}>
            <input
              type="checkbox"
              disabled={!completed.length}
              checked={allChosen}
              onChange={(e) => onSelectAllCompleted(e.target.checked)}
              className="size-4 cursor-pointer accent-ink disabled:cursor-not-allowed disabled:opacity-35"
            />
            全选
          </label>
          <Button size="sm" variant="ghost" disabled={!chosenCount} onClick={() => onDownloadZip("result")}>
            <Download aria-hidden />
            下载结果{chosenCount ? `（${chosenCount}）` : ""}
          </Button>
          <Button size="sm" variant="ghost" disabled={!chosenCount} onClick={() => onDownloadZip("original")}>
            下载原文
          </Button>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" className="@max-xl:w-8 @max-xl:px-0" onClick={onPickFiles}>
              <FilePlus aria-hidden />
              <span className="@max-xl:sr-only">添加文件</span>
            </Button>
            <Button size="sm" variant="ghost" className="@max-xl:w-8 @max-xl:px-0" disabled={running} onClick={onClearAll}>
              <Trash2 aria-hidden />
              <span className="@max-xl:sr-only">清空</span>
            </Button>
          </div>
        </div>

        {running ? (
          <div className="grid gap-1.5 border-b border-line py-2.5">
            <div className="flex justify-between font-num text-timecode text-ink-muted tabular-nums">
              <span>
                处理进度 {runDone} / {runTotal}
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
            <AiItemRow
              key={item.id}
              item={item}
              selected={selected.has(item.id)}
              onSelect={(on) => onToggleSelect(item.id, on)}
              onOpen={() => onOpenPreview(item.id)}
              onDownload={() => onDownloadAiOne(item)}
              onRemove={() => onRemoveItem(item.id)}
              removable={item.status !== "processing"}
            />
          ))}
        </ul>
      </div>
    );
  }

  // 本地规则 / 导出分页：实时 Diff / 左右对照 / 纯结果 / 批量列表 + 底部胶卷式文件条
  const activeItem = items.find((i) => i.id === activeId) ?? items[0]!;
  const activeRes = localResults.get(activeItem.id) ?? { output: activeItem.content, stepStats: [], changed: false };
  const origLines = activeItem.content.split(/\r?\n/).length;
  const outLines = activeRes.output ? activeRes.output.split(/\r?\n/).length : 0;
  const changedCount = items.filter((i) => localResults.get(i.id)?.changed).length;

  return (
    <div {...onDrag} className="@container grid size-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto] self-stretch justify-self-stretch">
      {/* 舞台顶部视图切换与实时统计 */}
      <div className="flex flex-wrap items-center gap-3 border-b border-line bg-[#090909] px-5 py-2.5">
        <div role="tablist" aria-label="预览方式" className="inline-flex rounded-sm border border-line bg-mist p-0.5">
          {VIEW_TABS.map((v) => {
            const active = viewMode === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onViewModeChange(v.id)}
                className={cn(
                  "focus-ring h-6.5 cursor-pointer rounded-xs border-0 px-2.5 text-micro font-bold transition-colors duration-(--dur-quick)",
                  active ? "bg-ink text-ground" : "bg-transparent text-ink-muted hover:text-ink",
                )}
              >
                {v.id === "queue" ? `${v.label} (${items.length})` : v.label}
              </button>
            );
          })}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3 font-num text-micro text-ink-muted tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className={cn("size-1.5 rounded-full", activeRes.changed ? "bg-[#34d399]" : "bg-ink-faint")} />
            {origLines} → {outLines} 行
          </span>
          <span>
            {activeItem.content.length} → {activeRes.output.length} 字
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i aria-hidden className="size-1.5 rounded-full bg-sky" />
            {changedCount}/{items.length} 份有变更
          </span>
        </div>
      </div>

      {/* 暗房主内容区 */}
      <div className="min-h-0 overflow-auto px-5 py-5 lg:px-7">
        {viewMode === "diff" ? (
          <DiffView before={activeItem.content} after={activeRes.output} />
        ) : viewMode === "split" ? (
          <div className="grid h-full min-h-[360px] grid-cols-1 gap-4 @2xl:grid-cols-2 @2xl:gap-0">
            <div className="flex min-h-0 flex-col @2xl:border-r @2xl:border-line @2xl:pr-5">
              <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2 text-micro font-bold text-ink-faint">
                <span>原文（可直接编辑）</span>
                <span className="font-num tabular-nums">
                  {origLines} 行 · {activeItem.content.length} 字
                </span>
              </div>
              <textarea
                aria-label={`编辑 ${activeItem.name} 原文`}
                value={activeItem.content}
                onChange={(e) => onEditContent(activeItem.id, e.target.value)}
                spellCheck={false}
                className="min-h-[260px] flex-1 resize-none border-0 bg-transparent font-sans text-[14px] leading-[1.85] text-ink outline-none"
              />
            </div>
            <div className="flex min-h-0 flex-col @2xl:pl-5">
              <div className="mb-2.5 flex items-center justify-between border-b border-line pb-2 text-micro font-bold text-ink-faint">
                <span>实时结果</span>
                <span className="font-num tabular-nums">
                  {outLines} 行 · {activeRes.output.length} 字
                </span>
              </div>
              <pre className="m-0 flex-1 overflow-auto font-sans text-[14px] leading-[1.85] break-words whitespace-pre-wrap text-ink">
                {activeRes.output || <span className="text-ink-faint">（处理结果为空）</span>}
              </pre>
            </div>
          </div>
        ) : viewMode === "result" ? (
          <pre className="mx-auto my-0 max-w-[980px] font-sans text-[14px] leading-[1.85] break-words whitespace-pre-wrap text-ink">
            {activeRes.output || <span className="text-ink-faint">（处理结果为空）</span>}
          </pre>
        ) : (
          <div className="mx-auto max-w-[1080px]">
            <div className="hidden grid-cols-[180px_minmax(0,1fr)_20px_minmax(0,1fr)_auto] gap-4 border-b border-line px-3 pb-2 text-micro font-bold tracking-[0.08em] text-ink-faint @2xl:grid">
              <span>文件名</span>
              <span>原文预览</span>
              <span />
              <span>实时结果</span>
              <span className="text-right">变更 / 操作</span>
            </div>
            <ul aria-label="文件" className="m-0 grid list-none divide-y divide-line p-0">
              {items.map((item) => {
                const res = localResults.get(item.id) ?? { output: item.content, stepStats: [], changed: false };
                const delta = res.output.length - item.content.length;
                const deltaText = !res.changed ? "无变化" : delta === 0 ? "已修改" : `${delta > 0 ? "+" : ""}${delta} 字`;
                const isActive = item.id === activeItem.id;
                return (
                  <li
                    key={item.id}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5 px-3 py-3.5 transition-colors hover:bg-mist/60 @2xl:grid-cols-[180px_minmax(0,1fr)_20px_minmax(0,1fr)_auto]",
                      isActive && "bg-mist",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActive(item.id);
                        onViewModeChange("diff");
                      }}
                      className="focus-ring grid min-w-0 cursor-pointer gap-0.5 rounded-xs border-0 bg-transparent p-0 text-left"
                    >
                      <span className="truncate text-ui font-bold text-ink">{item.name}</span>
                      <span className="font-num text-micro text-ink-faint tabular-nums">{formatFileSize(item.size)}</span>
                    </button>
                    <p className="m-0 line-clamp-2 hidden text-caption text-ink-muted @2xl:block">{previewText(item.content, 100)}</p>
                    <span aria-hidden className="hidden pt-1 text-center text-caption text-ink-faint @2xl:block">
                      →
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectActive(item.id);
                        onViewModeChange("diff");
                      }}
                      className="focus-ring col-start-1 line-clamp-2 cursor-pointer rounded-xs border-0 bg-transparent p-0 text-left text-caption text-ink/90 hover:text-ink @2xl:col-start-4"
                    >
                      {previewText(res.output, 100) || "（空）"}
                    </button>
                    <div className="col-start-2 row-start-1 flex items-center gap-1.5 @2xl:col-start-5">
                      <span className={cn("font-num text-micro tabular-nums", res.changed ? "text-sky-text" : "text-ink-faint")}>{deltaText}</span>
                      <IconButton icon={Download} label={`下载 ${item.name} 的结果`} size="sm" onClick={() => onDownloadLocalOne(item, res.output)} />
                      <IconButton icon={X} label={`移除 ${item.name}`} size="sm" onClick={() => onRemoveItem(item.id)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {/* 底部胶卷式文件条：对齐「加个水印」交互心智，悬停右上角直接移除，右侧加号直接新增 */}
      <div className="flex items-center gap-2 overflow-x-auto border-t border-line bg-[#0b0b0b] px-5 py-2.5">
        {items.map((item) => {
          const active = item.id === activeItem.id;
          const changed = Boolean(localResults.get(item.id)?.changed);
          return (
            <div
              key={item.id}
              className={cn(
                "group relative inline-flex h-9 flex-none items-center rounded-sm border transition-colors duration-(--dur-quick)",
                active ? "border-ink bg-mist-strong text-ink" : "border-line bg-[#111111] text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <button
                type="button"
                onClick={() => onSelectActive(item.id)}
                className="focus-ring flex h-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent pr-7 pl-3 text-caption font-medium text-inherit"
              >
                <span className="max-w-40 truncate">{item.name}</span>
                {changed ? <span className="font-num text-[11px] text-sky-text">已变</span> : null}
              </button>
              <button
                type="button"
                aria-label={`移除 ${item.name}`}
                onClick={() => onRemoveItem(item.id)}
                className="focus-ring absolute top-1/2 right-1.5 grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-mist-strong text-ink opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X aria-hidden className="size-3" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onPickFiles}
          className="focus-ring inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-sm border border-dashed border-line-strong bg-transparent px-3 text-caption text-ink-faint transition-colors hover:border-solid hover:bg-mist hover:text-ink"
        >
          <Plus aria-hidden className="size-3.5" />
          添加文件
        </button>
        <button
          type="button"
          onClick={onPasteText}
          className="focus-ring inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-sm border border-transparent bg-transparent px-2.5 text-caption text-ink-faint transition-colors hover:bg-mist hover:text-ink"
        >
          <ClipboardPaste aria-hidden className="size-3.5" />
          粘贴文本
        </button>
      </div>
    </div>
  );
}
