import { Check, Maximize, Minimize, RotateCcw } from "lucide-react";
import { Button } from "~/ui/button";
import { IconButton } from "~/ui/icon-button";
import { Kbd } from "~/ui/kbd";
import { cn } from "~/ui/lib/utils";
import { useHydrated } from "../media";
import { ActionSlot } from "./ActionSlot";
import { privacyNote, type ToolLayoutProps } from "./ToolShell";

function hotkeyLabel(hotkey: ToolLayoutProps["primary"]["hotkey"], mac: boolean) {
  if (hotkey === "space") return "Space";
  return mac ? "⌘ Enter" : "Ctrl Enter";
}

// 桌面去卡片化通栏工作台：左侧参数面 + 单根 1px 细分隔线 + 右侧暗房主舞台 + 贴底极简操作条。
export function DesktopToolLayout({ setStage, ...p }: ToolLayoutProps) {
  const hydrated = useHydrated();
  const mac = hydrated && /Mac|iPhone|iPad/.test(navigator.userAgent);
  const ready = p.ready !== false;
  const PrimaryIcon = p.primary.icon;
  return (
    <div
      data-immersive={p.fullscreen || undefined}
      className="grid h-[calc(100dvh-68px)] min-h-[560px] grid-cols-[288px_minmax(0,1fr)] bg-ground text-ink data-immersive:h-dvh data-immersive:grid-cols-1 lg:grid-cols-[312px_minmax(0,1fr)] min-[120rem]:h-[calc(100dvh-80px)] min-[120rem]:grid-cols-[348px_minmax(0,1fr)]"
    >
      <aside
        aria-label="设置"
        className={cn("flex min-h-0 flex-col gap-6 overflow-auto border-r border-line bg-[#0e0e0e] px-6 py-6 in-data-immersive:hidden", !ready && "invisible")}
      >
        {p.controls}
        <div className="mt-auto grid justify-items-start gap-2.5 border-t border-line pt-4">
          {p.onReset ? (
            <Button variant="ghost" size="sm" className="-ml-2.5" onClick={p.onReset}>
              <RotateCcw aria-hidden />
              恢复默认
            </Button>
          ) : null}
          <p className="m-0 text-micro text-ink-faint">{privacyNote(p.tool)}</p>
        </div>
      </aside>
      <section aria-label={p.tool.name} className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]">
        <h1 className="sr-only">{p.tool.name}</h1>
        <div
          ref={setStage}
          tabIndex={-1}
          data-over={p.dragOver ?? false}
          className="vf grid min-h-0 place-items-center overflow-hidden bg-[#070707] p-8 outline-none [--vf-inset:18px] lg:p-10"
        >
          {ready ? p.stage : null}
        </div>
        <div className="flex min-h-16 items-center gap-4 border-t border-line bg-[#0b0b0b] px-6">
          {/* 全屏放在操作栏最左边的固定位置，常态无底色 */}
          {p.immersive ? (
            <IconButton
              icon={p.fullscreen ? Minimize : Maximize}
              label={p.fullscreen ? "退出全屏" : "全屏"}
              onClick={p.toggleFullscreen}
              className="-ml-2"
            />
          ) : null}
          <div className="flex min-w-0 items-center gap-3 font-num text-timecode text-ink-muted tabular-nums">
            {ready ? p.status : null}
            <Kbd>{hotkeyLabel(p.primary.hotkey, mac)}</Kbd>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ActionSlot>{ready ? p.actions : null}</ActionSlot>
            {/* 固定最小宽度：“开始抽取”变“停下”、“导出图片”变进度时按钮不变窄，旁边的按钮也不挪 */}
            <Button
              variant="primary"
              size="lg"
              className="min-w-38"
              disabled={!ready || p.primary.disabled}
              onClick={p.primary.onClick}
            >
              {p.primary.done ? <Check aria-hidden /> : PrimaryIcon ? <PrimaryIcon aria-hidden /> : null}
              {p.primary.label}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
