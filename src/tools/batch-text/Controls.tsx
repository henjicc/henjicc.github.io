import { Download, SlidersHorizontal, Sparkles } from "lucide-react";
import { useId, useRef } from "react";
import { useIsMobile } from "~/shell/media";
import { cn } from "~/ui/lib/utils";
import { AiPanel } from "./AiPanel";
import { ExportPanel } from "./ExportPanel";
import { LocalRulesPanel } from "./LocalRulesPanel";
import type { ApiConfig, EndpointProblem } from "./logic/api";
import type { PromptTemplate } from "./logic/prompt";
import type { StepStat } from "./logic/rules";
import { useLocalRules } from "./store";

export type BatchTab = "local" | "ai" | "export";

const TABS: readonly { id: BatchTab; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: "local", label: "本地规则", icon: SlidersHorizontal },
  { id: "ai", label: "AI 处理", icon: Sparkles },
  { id: "export", label: "导出", icon: Download },
];

export function Controls({
  tab,
  onTabChange,
  stepStats,
  itemCount,
  running,
  configs,
  templates,
  config,
  template,
  apiKey,
  endpointProblem,
  testing,
  onOpenConfig,
  onOpenTemplate,
  onTestConnection,
  onSendToAi,
  onExportAllZip,
  onCopyMerged,
  onClearAll,
}: {
  tab: BatchTab;
  onTabChange: (tab: BatchTab) => void;
  stepStats: readonly StepStat[];
  itemCount: number;
  running: boolean;
  configs: readonly ApiConfig[];
  templates: readonly PromptTemplate[];
  config: ApiConfig | undefined;
  template: PromptTemplate | undefined;
  apiKey: string;
  endpointProblem: EndpointProblem | null;
  testing: boolean;
  onOpenConfig: () => void;
  onOpenTemplate: () => void;
  onTestConnection: () => void;
  onSendToAi: () => void;
  onExportAllZip: () => void;
  onCopyMerged: () => void;
  onClearAll: () => void;
}) {
  const mobile = useIsMobile();
  const enabledCount = useLocalRules((s) => s.steps.filter((x) => x.enabled).length);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const idPrefix = useId();

  function onTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    onTabChange(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className={cn(mobile ? "grid content-start gap-5" : "flex min-h-0 flex-1 flex-col")}>
      <div
        role="tablist"
        aria-label="处理模式与设置"
        className={cn("flex flex-none items-stretch border-b border-line", mobile ? "-mx-5 px-3" : "px-3")}
      >
        {TABS.map((t, i) => {
          const active = tab === t.id;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`${idPrefix}-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`${idPrefix}-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => onTabChange(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={cn(
                "focus-ring relative flex h-11 flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap border-0 bg-transparent px-1 text-[12.5px] transition-colors duration-(--dur-quick) ease-out select-none",
                active ? "font-bold text-ink" : "text-ink-faint hover:text-ink-muted",
              )}
            >
              <Icon aria-hidden className="size-3.5 flex-none" />
              <span>{t.label}</span>
              {t.id === "local" && enabledCount > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 font-num text-[10px] tabular-nums",
                    active ? "bg-ink/16 text-ink" : "bg-mist text-ink-faint",
                  )}
                >
                  {enabledCount}
                </span>
              ) : null}
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute right-2.5 bottom-0 left-2.5 h-[2px] rounded-full bg-ink transition-[opacity,scale] duration-(--dur-quick) ease-out",
                  active ? "scale-x-100 opacity-100" : "scale-x-50 opacity-0",
                )}
              />
            </button>
          );
        })}
      </div>

      <div
        id={`${idPrefix}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${tab}`}
        className={cn(mobile ? "grid content-start gap-6" : "grid min-h-0 flex-1 content-start gap-6 overflow-y-auto px-5 py-5")}
      >
        {tab === "local" ? (
          <LocalRulesPanel stepStats={stepStats} hasFiles={itemCount > 0} onSendToAi={onSendToAi} />
        ) : tab === "ai" ? (
          <AiPanel
            configs={configs}
            templates={templates}
            config={config}
            template={template}
            apiKey={apiKey}
            endpointProblem={endpointProblem}
            testing={testing}
            onOpenConfig={onOpenConfig}
            onOpenTemplate={onOpenTemplate}
            onTestConnection={onTestConnection}
          />
        ) : (
          <ExportPanel
            itemCount={itemCount}
            running={running}
            onExportAllZip={onExportAllZip}
            onCopyMerged={onCopyMerged}
            onClearAll={onClearAll}
          />
        )}
      </div>
    </div>
  );
}
