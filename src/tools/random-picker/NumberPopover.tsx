import { Hash } from "lucide-react";
import { Popover } from "radix-ui";
import { useMemo, useState } from "react";
import { Button } from "~/ui/button";
import { Switch } from "~/ui/switch";
import { TextField } from "~/ui/text-field";
import { generateNumbers, validateRange, type RangeErrors } from "./logic/numbers";

/**
 * 紧邻「导入文件」的特殊名单生成入口：原地锚定浮层展开，不常驻占左侧栏版面。
 */
export function NumberPopover({
  onReplace,
  onAppend,
}: {
  onReplace: (names: string[]) => void;
  onAppend: (names: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("1");
  const [end, setEnd] = useState("50");
  const [step, setStep] = useState("1");
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [padZero, setPadZero] = useState(true);
  const [errors, setErrors] = useState<RangeErrors>({});

  const range = useMemo(
    () => ({
      start: Number(start),
      end: Number(end),
      step: Number(step || "1"),
      padZero,
      prefix,
      suffix,
    }),
    [start, end, step, padZero, prefix, suffix],
  );

  const preview = useMemo(() => {
    const errs = validateRange(range);
    if (Object.keys(errs).length) return null;
    const list = generateNumbers(range);
    if (!list.length) return null;
    const head = list.slice(0, 3).join(" · ");
    const tail = list.length > 3 ? ` … ${list[list.length - 1]}` : "";
    return { count: list.length, sample: `${head}${tail}` };
  }, [range]);

  function submit(mode: "replace" | "append") {
    const found = validateRange(range);
    setErrors(found);
    if (Object.keys(found).length) return;
    const list = generateNumbers(range);
    if (!list.length) return;
    if (mode === "replace") onReplace(list);
    else onAppend(list);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" variant="ghost">
          <Hash aria-hidden />
          生成号码
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label="生成号码"
          className="z-50 grid w-[min(300px,calc(100vw-24px))] gap-3.5 rounded-lg border border-line-strong bg-[#111111] p-4 text-ink shadow-float outline-none"
        >
          <div className="flex items-baseline justify-between">
            <span className="text-ui font-bold text-ink">生成号码名单</span>
            {preview ? <span className="font-num text-micro text-ink-muted tabular-nums">共 {preview.count} 项</span> : null}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <TextField label="起始" inputMode="numeric" value={start} onChange={setStart} error={errors.start} />
            <TextField label="结束" inputMode="numeric" value={end} onChange={setEnd} error={errors.end} />
            <TextField label="步长" inputMode="numeric" value={step} onChange={setStep} error={errors.step} />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <TextField label="前缀（可选）" placeholder="如 第" value={prefix} onChange={setPrefix} maxLength={12} />
            <TextField label="后缀（可选）" placeholder="如 号" value={suffix} onChange={setSuffix} maxLength={12} />
          </div>

          <Switch label="按位数补零" checked={padZero} onCheckedChange={setPadZero} />

          {preview ? (
            <div className="truncate rounded-sm border border-line bg-[#090909] px-2.5 py-1.5 font-num text-micro text-ink-muted tabular-nums">
              {preview.sample}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => submit("append")}>
              追加
            </Button>
            <Button size="sm" variant="primary" onClick={() => submit("replace")}>
              替换名单
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
