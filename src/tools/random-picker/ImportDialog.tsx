import { Check, FileSpreadsheet, FileText } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "~/ui/button";
import { Dialog, DialogContent, DialogTitle } from "~/ui/dialog";
import { cn } from "~/ui/lib/utils";
import { Segmented } from "~/ui/segmented";
import { Switch } from "~/ui/switch";
import {
  extractFromTable,
  extractFromText,
  looksLikeHeaderRow,
  suggestNameColumn,
  type ParsedSource,
  type TextSplitMode,
} from "./logic/import";

function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

type ImportDialogProps = {
  source: ParsedSource | null;
  onClose: () => void;
  onConfirm: (names: string[], mode: "replace" | "append") => void;
};

function ImportDialogBody({ source, onClose, onConfirm }: { source: ParsedSource; onClose: () => void; onConfirm: ImportDialogProps["onConfirm"] }) {
  // 表格状态
  const [sheetIndex, setSheetIndex] = useState(0);
  const [selectedCols, setSelectedCols] = useState<number[]>(() => (source.kind === "table" ? [source.suggestedColumn] : [0]));
  const [allCells, setAllCells] = useState(false);
  const [skipHeader, setSkipHeader] = useState(() => (source.kind === "table" ? source.suggestedSkipHeader : false));

  // 文本状态
  const [textMode, setTextMode] = useState<TextSplitMode>(() => (source.kind === "text" ? source.suggestedMode : "lines"));

  // 通用清洗选项
  const [stripPrefix, setStripPrefix] = useState(() => (source.kind === "text" ? source.suggestedStripPrefix : false));
  const [dedupe, setDedupe] = useState(false);

  const sheet = source.kind === "table" ? (source.sheets[sheetIndex] ?? source.sheets[0]!) : null;
  const maxCols = useMemo(() => (sheet ? Math.min(12, Math.max(1, ...sheet.rows.slice(0, 20).map((r) => r.length))) : 1), [sheet]);

  const extracted = useMemo(() => {
    if (source.kind === "table") {
      return extractFromTable(source, {
        sheetIndex,
        columns: allCells ? "all" : selectedCols,
        skipHeader,
        stripPrefix,
        dedupe,
      });
    }
    return extractFromText(source.rawText, { mode: textMode, stripPrefix, dedupe });
  }, [source, sheetIndex, allCells, selectedCols, skipHeader, stripPrefix, dedupe, textMode]);

  function switchSheet(nextIdx: number) {
    if (source.kind !== "table") return;
    setSheetIndex(nextIdx);
    const nextSheet = source.sheets[nextIdx];
    if (nextSheet) {
      setSelectedCols([suggestNameColumn(nextSheet.rows)]);
      setSkipHeader(looksLikeHeaderRow(nextSheet.rows));
    }
  }

  function toggleColumn(col: number) {
    setAllCells(false);
    setSelectedCols((prev) => {
      if (prev.includes(col)) {
        return prev.length > 1 ? prev.filter((c) => c !== col) : prev;
      }
      return [...prev, col].sort((a, b) => a - b);
    });
  }

  const Icon = source.kind === "table" ? FileSpreadsheet : FileText;

  return (
    <>
      <div className="flex items-center gap-2.5 pr-6">
        <Icon aria-hidden className="size-4 flex-none text-ink-muted" />
        <DialogTitle className="truncate">导入名单 · {source.filename}</DialogTitle>
        <span className="ml-auto flex-none rounded-sm border border-line-strong px-2 py-0.5 font-num text-micro text-ink-muted">
          {source.formatLabel}
        </span>
      </div>

      {source.kind === "table" && sheet ? (
        <div className="grid gap-3.5">
          {source.sheets.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-caption text-ink-muted">工作表</span>
              {source.sheets.map((s, i) => (
                <button
                  key={`${i}-${s.name}`}
                  type="button"
                  onClick={() => switchSheet(i)}
                  className={cn(
                    "focus-ring cursor-pointer rounded-sm border px-2.5 py-1 text-caption transition-colors duration-(--dur-quick)",
                    i === sheetIndex
                      ? "border-line-strong bg-mist-strong font-bold text-ink"
                      : "border-transparent bg-transparent text-ink-muted hover:bg-mist hover:text-ink",
                  )}
                >
                  {s.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption text-ink-muted">点击列头选择提取列（可多选拼接）</span>
              <button
                type="button"
                onClick={() => setAllCells((v) => !v)}
                className={cn(
                  "focus-ring cursor-pointer rounded-sm border px-2 py-0.5 text-micro transition-colors duration-(--dur-quick)",
                  allCells
                    ? "border-line-strong bg-ink font-bold text-ground"
                    : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                提取全部非空单元格
              </button>
            </div>

            <div className="max-h-44 overflow-auto rounded-md border border-line bg-[#090909]">
              <table className="w-full border-collapse text-left text-caption">
                <thead>
                  <tr className="border-b border-line bg-[#111111]">
                    {Array.from({ length: maxCols }, (_, col) => {
                      const active = allCells || selectedCols.includes(col);
                      const headText = skipHeader && sheet.rows[0]?.[col] ? sheet.rows[0]![col] : `列 ${colLetter(col)}`;
                      return (
                        <th key={col} className="p-0">
                          <button
                            type="button"
                            onClick={() => toggleColumn(col)}
                            className={cn(
                              "flex w-full cursor-pointer items-center gap-1.5 border-0 px-2.5 py-2 text-left text-caption transition-colors duration-(--dur-quick)",
                              active ? "bg-ink/12 font-bold text-ink" : "bg-transparent text-ink-muted hover:bg-mist hover:text-ink",
                            )}
                          >
                            <span className="truncate">{headText}</span>
                            {active && !allCells ? <Check aria-hidden className="ml-auto size-3 flex-none text-ink" /> : null}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sheet.rows.slice(skipHeader ? 1 : 0, (skipHeader ? 1 : 0) + 5).map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-line/60 last:border-b-0">
                      {Array.from({ length: maxCols }, (_, col) => {
                        const active = allCells || selectedCols.includes(col);
                        return (
                          <td
                            key={col}
                            className={cn("max-w-[140px] truncate px-2.5 py-1.5", active ? "bg-ink/[0.04] text-ink" : "text-ink-faint")}
                          >
                            {row[col] || "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Switch label="跳过首行表头" checked={skipHeader} onCheckedChange={setSkipHeader} />
            <Switch label="剥离编号前缀" checked={stripPrefix} onCheckedChange={setStripPrefix} />
            <Switch label="去除重复项" checked={dedupe} onCheckedChange={setDedupe} />
          </div>
        </div>
      ) : (
        <div className="grid gap-3.5">
          <div className="grid gap-2">
            <span className="text-caption text-ink-muted">解析方式</span>
            <Segmented<TextSplitMode>
              label="文本解析方式"
              block
              value={textMode}
              onValueChange={setTextMode}
              options={[
                { value: "lines", label: "按行拆分" },
                { value: "delimiters", label: "按逗号/顿号/分号拆分" },
                { value: "auto", label: "智能识别" },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Switch label="剥离序号前缀（如 1. 张三）" checked={stripPrefix} onCheckedChange={setStripPrefix} />
            <Switch label="去除重复项" checked={dedupe} onCheckedChange={setDedupe} />
          </div>
        </div>
      )}

      {/* 实时提取结果预览 */}
      <div className="grid gap-2 border-t border-line pt-3.5">
        <div className="flex items-baseline justify-between">
          <span className="text-caption text-ink-muted">解析预览</span>
          <span className="font-num text-caption font-bold text-ink tabular-nums">共 {extracted.length} 人</span>
        </div>
        {extracted.length ? (
          <div className="flex flex-wrap gap-1.5">
            {extracted.slice(0, 12).map((name, i) => (
              <span key={`${i}-${name}`} className="max-w-[160px] truncate rounded-sm border border-line bg-[#090909] px-2 py-0.5 text-caption text-ink">
                {name}
              </span>
            ))}
            {extracted.length > 12 ? (
              <span className="px-1 py-0.5 font-num text-caption text-ink-muted tabular-nums">… 其余 {extracted.length - 12} 人</span>
            ) : null}
          </div>
        ) : (
          <p className="m-0 text-caption text-ink-faint">当前解析方式下没有提取到有效名单，请切换列或解析方式</p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button size="sm" variant="ghost" onClick={onClose}>
          取消
        </Button>
        <Button size="sm" variant="ghost" disabled={!extracted.length} onClick={() => onConfirm(extracted, "append")}>
          追加到名单
        </Button>
        <Button size="sm" variant="primary" disabled={!extracted.length} onClick={() => onConfirm(extracted, "replace")}>
          导入名单（{extracted.length}）
        </Button>
      </div>
    </>
  );
}

export function ImportDialog({ source, onClose, onConfirm }: ImportDialogProps) {
  return (
    <Dialog open={source !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent aria-describedby={undefined} className="w-[min(560px,calc(100vw-24px))]">
        {source ? <ImportDialogBody key={`${source.filename}-${source.kind}`} source={source} onClose={onClose} onConfirm={onConfirm} /> : null}
      </DialogContent>
    </Dialog>
  );
}
