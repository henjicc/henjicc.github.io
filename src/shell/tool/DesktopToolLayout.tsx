import { Check, Maximize, Minimize, RotateCcw } from "lucide-react";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "~/ui/button";
import { IconButton } from "~/ui/icon-button";
import { Kbd } from "~/ui/kbd";
import { cn } from "~/ui/lib/utils";
import { useHydrated } from "../media";
import { ActionSlot } from "./ActionSlot";
import { privacyNote, type ToolLayoutProps } from "./ToolShell";

const useSafeLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

function hotkeyLabel(hotkey: ToolLayoutProps["primary"]["hotkey"], mac: boolean) {
  if (hotkey === "space") return "Space";
  return mac ? "⌘ Enter" : "Ctrl Enter";
}

// 桌面去卡片化通栏工作台：左侧参数面 + 单根 1px 细分隔线 + 右侧暗房主舞台（可选顶栏右上角主操作或贴底操作条）。
export function DesktopToolLayout({ setStage, ...p }: ToolLayoutProps) {
  const hydrated = useHydrated();
  const mac = hydrated && /Mac|iPhone|iPad/.test(navigator.userAgent);
  const ready = p.ready !== false;
  const PrimaryIcon = p.primary.icon;
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);

  // 客户端从非工具页跳进工具页时，顶栏 #tool-header-actions 与本组件在同一轮提交进 DOM，需在提交后同步挂接 Portal
  useSafeLayoutEffect(() => {
    setHeaderSlot(p.headerToolbar ? document.getElementById("tool-header-actions") : null);
  }, [p.headerToolbar]);

  const primaryButton = (
    <Button
      variant="primary"
      size={p.headerToolbar ? "md" : "lg"}
      className={p.headerToolbar ? "min-w-28" : "min-w-38"}
      disabled={!ready || p.primary.disabled}
      onClick={p.primary.onClick}
    >
      {p.primary.done ? <Check aria-hidden /> : PrimaryIcon ? <PrimaryIcon aria-hidden /> : null}
      {p.primary.label}
    </Button>
  );

  const noBottomBar = Boolean(p.headerToolbar || p.hideBottomBar);
  const renderedStage = typeof p.stage === "function" ? p.stage({ fullscreen: p.fullscreen, toggleFullscreen: p.toggleFullscreen }) : p.stage;

  return (
    <div
      data-immersive={p.fullscreen || undefined}
      className="grid h-[calc(100dvh-68px)] min-h-[560px] grid-cols-[288px_minmax(0,1fr)] bg-ground text-ink data-immersive:h-dvh data-immersive:grid-cols-1 lg:grid-cols-[316px_minmax(0,1fr)] min-[120rem]:h-[calc(100dvh-80px)] min-[120rem]:grid-cols-[348px_minmax(0,1fr)]"
    >
      {headerSlot
        ? createPortal(
            <>
              {p.onReset ? (
                <Button variant="ghost" size="sm" onClick={p.onReset}>
                  <RotateCcw aria-hidden />
                  恢复默认
                </Button>
              ) : null}
              <ActionSlot>{ready ? p.actions : null}</ActionSlot>
              {primaryButton}
            </>,
            headerSlot,
          )
        : null}

      <aside
        aria-label="设置"
        className={cn(
          "flex min-h-0 flex-col border-r border-line bg-[#0e0e0e] in-data-immersive:hidden",
          p.flushControls ? "overflow-hidden" : "gap-6 overflow-auto px-6 py-6",
          !ready && "invisible",
        )}
      >
        {p.flushControls ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{p.controls}</div>
            {p.hidePrivacyNote ? null : (
              <div className="flex-none border-t border-line px-6 py-3">
                <p className="m-0 text-micro text-ink-faint">{privacyNote(p.tool)}</p>
              </div>
            )}
          </>
        ) : (
          <>
            {p.controls}
            {p.onReset || !p.hidePrivacyNote ? (
              <div className="mt-auto grid justify-items-start gap-2.5 border-t border-line pt-4">
                {p.onReset ? (
                  <Button variant="ghost" size="sm" className="-ml-2.5" onClick={p.onReset}>
                    <RotateCcw aria-hidden />
                    恢复默认
                  </Button>
                ) : null}
                {p.hidePrivacyNote ? null : <p className="m-0 text-micro text-ink-faint">{privacyNote(p.tool)}</p>}
              </div>
            ) : null}
          </>
        )}
      </aside>

      <section aria-label={p.tool.name} className={cn("grid min-h-0", noBottomBar ? "grid-rows-[minmax(0,1fr)]" : "grid-rows-[minmax(0,1fr)_auto]")}>
        <h1 className="sr-only">{p.tool.name}</h1>
        <div
          ref={setStage}
          tabIndex={-1}
          data-over={p.dragOver ?? false}
          className={cn(
            "vf grid min-h-0 place-items-center overflow-hidden bg-[#070707] outline-none [--vf-inset:18px]",
            p.flushStage ? "p-0" : "p-7 lg:p-9",
          )}
        >
          {ready ? renderedStage : null}
        </div>
        {noBottomBar ? null : (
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
              {primaryButton}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
