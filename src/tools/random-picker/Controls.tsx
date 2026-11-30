import { Disc, FileUp, Orbit, RotateCcw, Sparkles, Users, Waves, Wind, Zap } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useIsMobile } from "~/shell/media";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";
import { Slider } from "~/ui/slider";
import { Switch } from "~/ui/switch";
import { Textarea } from "~/ui/textarea";
import { EFFECTS, warmUpFxGpu, type EffectId } from "./gpu-fx";
import { ROSTER_FILE_ACCEPT } from "./logic/import";
import { NumberPopover } from "./NumberPopover";
import { useSession, useSettings } from "./store";

type TabId = "roster" | "fx";

const TABS = [
  { id: "roster", label: "名单", icon: Users },
  { id: "fx", label: "特效", icon: Sparkles },
] as const;

const EFFECT_ICONS: Record<EffectId, typeof Orbit> = {
  orbital: Orbit,
  aurora: Waves,
  warp: Zap,
  singularity: Disc,
  minimal: Wind,
};

function RenderEngineRow({ onReset }: { onReset: () => void }) {
  const [gpu, setGpu] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void warmUpFxGpu().then((ok) => live && setGpu(ok));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="flex items-center justify-between border-t border-line pt-4 text-caption">
      <span className="inline-flex items-center gap-1.5 font-num text-ink-muted">
        <i aria-hidden className={cn("size-1.5 rounded-full", gpu ? "bg-moss" : "bg-ink-faint")} />
        {gpu === null ? "引擎检测中" : gpu ? "WebGPU 加速" : "Canvas 2D"}
      </span>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-micro" onClick={onReset}>
        <RotateCcw aria-hidden className="size-3" />
        恢复默认
      </Button>
    </div>
  );
}

export function Controls({
  namesCount,
  running,
  onPickFile,
  onReplaceNames,
  onAppendNames,
  onClearPicked,
  onReset,
}: {
  namesCount: number;
  running: boolean;
  onPickFile: (file: File | undefined) => void;
  onReplaceNames: (list: string[], message: string) => void;
  onAppendNames: (list: string[], message: string) => void;
  onClearPicked: () => void;
  onReset: () => void;
}) {
  const mobile = useIsMobile();
  const { noRepeat, intervalMs, fontScale, effect, drumView } = useSettings();
  const { namesText, picked } = useSession();
  const [tab, setTab] = useState<TabId>("roster");
  const fileRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const idPrefix = useId();

  function onTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    setTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className={cn(mobile ? "grid content-start gap-5" : "flex min-h-0 flex-1 flex-col")}>
      <div
        role="tablist"
        aria-label="参数分类"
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
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={cn(
                "focus-ring relative flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 border-0 bg-transparent px-2 text-[13px] transition-colors duration-(--dur-quick) ease-out select-none",
                active ? "font-bold text-ink" : "text-ink-faint hover:text-ink-muted",
              )}
            >
              <Icon aria-hidden className="size-3.5 flex-none" />
              <span>{t.label}</span>
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute right-3 bottom-0 left-3 h-[2px] rounded-full bg-ink transition-[opacity,scale] duration-(--dur-quick) ease-out",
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
        className={cn(mobile ? "grid content-start gap-6" : "grid min-h-0 flex-1 content-start gap-6 overflow-y-auto px-6 py-6")}
      >
        {tab === "roster" ? (
          <>
            {mobile && picked.length > 0 && !running ? (
              <ControlGroup title="抽取记录">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-ui text-ink">已抽 {picked.length} 人</span>
                  <Button variant="ghost" size="sm" onClick={onClearPicked}>
                    清空记录
                  </Button>
                </div>
              </ControlGroup>
            ) : null}

            <ControlGroup title="名单">
              <div className="grid gap-2">
                <div className="flex items-baseline justify-between">
                  <label htmlFor="picker-names" className="text-ui text-ink">
                    每行一个名字
                  </label>
                  <span className="font-num text-micro text-ink-faint tabular-nums">{namesCount} 人</span>
                </div>
                <Textarea
                  id="picker-names"
                  rows={7}
                  className="min-h-40"
                  value={namesText}
                  onChange={(e) => useSession.setState({ namesText: e.target.value })}
                  spellCheck={false}
                />
              </div>

              {/* 导入文件 + 旁边的特殊形式「生成号码」+ 清空 */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" onClick={() => fileRef.current?.click()}>
                  <FileUp aria-hidden />
                  导入文件
                </Button>
                <NumberPopover
                  onReplace={(list) => onReplaceNames(list, `已生成 ${list.length} 个号码`)}
                  onAppend={(list) => onAppendNames(list, `已追加 ${list.length} 个号码`)}
                />
                {namesText ? (
                  <Button size="sm" variant="ghost" onClick={() => onReplaceNames([], "已清空名单")}>
                    清空名单
                  </Button>
                ) : null}
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  accept={ROSTER_FILE_ACCEPT}
                  onChange={(e) => {
                    onPickFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </div>
              <p className="m-0 text-micro text-ink-faint">支持 Excel (.xlsx/.ods/.xls)、CSV/TSV、JSON、TXT/MD，也可直接拖入页面</p>
            </ControlGroup>

            <ControlGroup title="规则">
              <Switch label="抽过的人不再抽到" checked={noRepeat} onCheckedChange={(v) => useSettings.setState({ noRepeat: v })} />
              <Slider
                label="滚动间隔"
                min={30}
                max={150}
                step={10}
                unit=" ms"
                value={intervalMs}
                onValueChange={(v) => useSettings.setState({ intervalMs: v })}
              />
            </ControlGroup>
          </>
        ) : (
          <>
            <ControlGroup title="WebGPU 舞台特效">
              <div role="radiogroup" aria-label="舞台特效" className="grid gap-1.5">
                {EFFECTS.map((ef) => {
                  const Icon = EFFECT_ICONS[ef.id];
                  const active = effect === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => useSettings.setState({ effect: ef.id })}
                      className={cn(
                        "focus-ring flex w-full cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-[background-color,border-color,color] duration-(--dur-quick) ease-out",
                        active
                          ? "border-line-strong bg-ink/[0.08] text-ink"
                          : "border-transparent bg-transparent text-ink-muted hover:bg-mist hover:text-ink",
                      )}
                    >
                      <Icon aria-hidden className={cn("mt-0.5 size-4 flex-none", active ? "text-ink" : "text-ink-faint")} />
                      <span className="grid min-w-0 gap-0.5">
                        <span className={cn("text-ui leading-snug", active ? "font-bold text-ink" : "text-ink/85")}>{ef.name}</span>
                        <span className="text-micro leading-snug text-ink-faint">{ef.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </ControlGroup>

            <ControlGroup title="画面">
              <Slider label="文字大小" min={50} max={200} step={10} unit="%" value={fontScale} onValueChange={(v) => useSettings.setState({ fontScale: v })} />
              <Switch label="滚动滚筒景深" checked={drumView} onCheckedChange={(v) => useSettings.setState({ drumView: v })} />
              <RenderEngineRow onReset={onReset} />
            </ControlGroup>
          </>
        )}
      </div>
    </div>
  );
}
