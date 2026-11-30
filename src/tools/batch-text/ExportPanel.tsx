import { Copy, Download, Trash2 } from "lucide-react";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { Button } from "~/ui/button";
import { Segmented } from "~/ui/segmented";
import { TextField } from "~/ui/text-field";
import type { ExportFormat } from "./logic/files";
import { useSettings } from "./store";

export function ExportPanel({
  itemCount,
  running,
  onExportAllZip,
  onCopyMerged,
  onClearAll,
}: {
  itemCount: number;
  running: boolean;
  onExportAllZip: () => void;
  onCopyMerged: () => void;
  onClearAll: () => void;
}) {
  const { exportFormat, exportSuffix } = useSettings();

  return (
    <div className="grid content-start gap-6">
      <ControlGroup title="结果文件格式">
        <Segmented<ExportFormat>
          label="结果文件格式"
          block
          value={exportFormat}
          onValueChange={(v) => useSettings.setState({ exportFormat: v })}
          options={[
            { value: "keep", label: "保持原格式" },
            { value: "txt", label: "TXT" },
            { value: "md", label: "Markdown" },
          ]}
        />
        <TextField
          label="文件名后缀"
          placeholder="例如 _processed（留空保持原名）"
          spellCheck={false}
          value={exportSuffix}
          onChange={(v) => useSettings.setState({ exportSuffix: v })}
        />
      </ControlGroup>

      <ControlGroup title="批量操作">
        <div className="grid gap-2">
          <Button size="sm" disabled={itemCount === 0} onClick={onExportAllZip}>
            <Download aria-hidden />
            打包下载全部 ZIP{itemCount ? `（${itemCount}）` : ""}
          </Button>
          <Button size="sm" variant="ghost" disabled={itemCount === 0} onClick={onCopyMerged} className="border border-line bg-mist text-ink hover:bg-mist-strong">
            <Copy aria-hidden />
            合并为一个文本并复制
          </Button>
          <Button size="sm" variant="ghost" disabled={itemCount === 0 || running} onClick={onClearAll} className="text-ink-muted hover:text-ember">
            <Trash2 aria-hidden />
            清空全部文件
          </Button>
        </div>
      </ControlGroup>
    </div>
  );
}
