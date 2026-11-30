import { ArrowDown, ArrowRight, ArrowUp, Plus, Sparkles, X } from "lucide-react";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";
import { Switch } from "~/ui/switch";
import { toast } from "~/ui/sonner";
import {
  createRuleStep,
  REGEX_SNIPPETS,
  RULE_PRESETS,
  STEP_LABELS,
  type CaseMode,
  type ExtractKind,
  type LineSortMode,
  type RegexFlags,
  type RuleStep,
  type RuleStepType,
  type StepStat,
} from "./logic/rules";
import { newId, useLocalRules } from "./store";

const ADD_OPTIONS: readonly { type: RuleStepType; badge: string; label: string }[] = [
  { type: "regex", badge: ".*", label: "查找 / 正则替换" },
  { type: "whitespace", badge: "¶", label: "空白与换行" },
  { type: "lines", badge: "↕", label: "去重 / 排序 / 前后缀" },
  { type: "filter", badge: "⧩", label: "按行过滤" },
  { type: "typography", badge: "Aa", label: "中英排版 / 大小写" },
  { type: "extract", badge: "⌕", label: "正则提取" },
];

const FLAG_META: readonly { key: keyof RegexFlags; title: string }[] = [
  { key: "g", title: "全局匹配 (g)" },
  { key: "i", title: "忽略大小写 (i)" },
  { key: "m", title: "多行 ^/$ (m)" },
  { key: "s", title: "点号匹配换行 (s)" },
];

const FIELD_CLS =
  "focus-ring w-full rounded-sm border border-line bg-[#070707] px-2.5 py-1.5 text-caption text-ink placeholder:text-ink-faint transition-colors duration-(--dur-quick) focus:border-line-strong";

export function LocalRulesPanel({
  stepStats,
  hasFiles,
  onSendToAi,
}: {
  stepStats: readonly StepStat[];
  hasFiles: boolean;
  onSendToAi: () => void;
}) {
  const { steps, activePresetId } = useLocalRules();

  function setSteps(updater: (prev: RuleStep[]) => RuleStep[], clearPreset = true) {
    useLocalRules.setState((s) => ({
      steps: updater(s.steps),
      activePresetId: clearPreset ? null : s.activePresetId,
    }));
  }

  function patchStep<T extends RuleStep>(id: string, patch: Partial<T>) {
    setSteps((prev) => prev.map((step) => (step.id === id ? ({ ...step, ...patch } as RuleStep) : step)));
  }

  function applyPreset(presetId: string) {
    const preset = RULE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    useLocalRules.setState({ steps: preset.createSteps(newId), activePresetId: preset.id });
    toast(`已套用预设：${preset.name}`);
  }

  function moveStep(index: number, delta: -1 | 1) {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= steps.length) return;
    setSteps((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(nextIdx, 0, moved!);
      return next;
    });
  }

  return (
    <div className="grid content-start gap-6">
      <ControlGroup title="快捷预设">
        <div className="flex flex-wrap gap-1.5">
          {RULE_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={cn(
                  "focus-ring h-7 cursor-pointer rounded-full border px-2.5 text-micro transition-colors duration-(--dur-quick) ease-out",
                  active
                    ? "border-ink bg-ink font-bold text-ground"
                    : "border-line bg-transparent text-ink-muted hover:border-line-strong hover:bg-mist hover:text-ink",
                )}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </ControlGroup>

      <div className="grid gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-micro font-bold tracking-[0.12em] text-ink-faint">处理流水线</span>
          {steps.length > 0 ? (
            <button
              type="button"
              onClick={() => useLocalRules.setState({ steps: [], activePresetId: null })}
              className="focus-ring cursor-pointer rounded-xs border-0 bg-transparent px-1 py-0.5 text-micro text-ink-faint transition-colors hover:text-ink"
            >
              清空规则
            </button>
          ) : null}
        </div>

        {steps.length === 0 ? (
          <div className="rounded-sm border border-dashed border-line px-3 py-5 text-center text-caption text-ink-faint">
            还没有规则，点下方添加或直接选一个预设
          </div>
        ) : (
          <div className="grid gap-2">
            {steps.map((step, idx) => {
              const stat = stepStats.find((s) => s.id === step.id);
              const hitLabel = stat?.error
                ? "正则有误"
                : !step.enabled
                  ? "已停用"
                  : stat?.hits
                    ? step.type === "regex" || step.type === "extract"
                      ? `命中 ${stat.hits}`
                      : "已生效"
                    : "无变更";

              return (
                <div
                  key={step.id}
                  className={cn(
                    "overflow-hidden rounded-sm border bg-mist transition-colors duration-(--dur-quick)",
                    stat?.error ? "border-ember/70" : "border-line hover:border-line-strong",
                    !step.enabled && "opacity-50",
                  )}
                >
                  <div className="flex items-center gap-1.5 px-2.5 py-2">
                    <button
                      type="button"
                      aria-expanded={step.open}
                      onClick={() => patchStep(step.id, { open: !step.open })}
                      className="focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xs border-0 bg-transparent p-0 text-left"
                    >
                      <span className="grid size-4.5 flex-none place-items-center rounded-xs bg-mist-strong font-num text-[11px] font-bold text-ink-muted tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="truncate text-caption font-bold text-ink">{STEP_LABELS[step.type]}</span>
                      <span
                        className={cn(
                          "ml-auto flex-none font-num text-[11px] tabular-nums",
                          stat?.error ? "text-ember" : stat?.changed ? "text-sky-text" : "text-ink-faint",
                        )}
                      >
                        {hitLabel}
                      </span>
                    </button>

                    <div className="flex flex-none items-center gap-1 pl-0.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={step.enabled}
                        aria-label={`启用步骤 ${idx + 1} ${STEP_LABELS[step.type]}`}
                        onClick={() => patchStep(step.id, { enabled: !step.enabled })}
                        className={cn(
                          "focus-ring relative h-4 w-7 cursor-pointer rounded-full border-0 p-0 transition-colors duration-(--dur-quick)",
                          step.enabled ? "bg-ink" : "bg-mist-strong",
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "block size-3 rounded-full transition-transform duration-(--dur-quick)",
                            step.enabled ? "translate-x-3.5 bg-ground" : "translate-x-0.5 bg-ink-muted",
                          )}
                        />
                      </button>
                      <button
                        type="button"
                        aria-label={`删除步骤 ${idx + 1}`}
                        onClick={() => setSteps((prev) => prev.filter((x) => x.id !== step.id))}
                        className="focus-ring grid size-5.5 cursor-pointer place-items-center rounded-xs border-0 bg-transparent text-ink-faint hover:bg-mist-strong hover:text-ink"
                      >
                        <X aria-hidden className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {step.open ? (
                    <div className="grid gap-2.5 border-t border-line/70 px-2.5 pt-2.5 pb-3">
                      {step.type === "regex" ? (
                        <>
                          <div className="grid gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label htmlFor={`pat-${step.id}`} className="text-micro text-ink-muted">
                                查找内容
                              </label>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-pressed={step.isRegex}
                                  title="使用正则表达式"
                                  onClick={() => patchStep(step.id, { isRegex: !step.isRegex })}
                                  className={cn(
                                    "focus-ring h-5.5 cursor-pointer rounded-xs border px-1.5 font-mono text-[11px] transition-colors",
                                    step.isRegex
                                      ? "border-sky/50 bg-sky/15 font-bold text-sky-text"
                                      : "border-line bg-transparent text-ink-faint hover:text-ink",
                                  )}
                                >
                                  .*
                                </button>
                                {step.isRegex
                                  ? FLAG_META.map((fl) => (
                                      <button
                                        key={fl.key}
                                        type="button"
                                        aria-pressed={step.flags[fl.key]}
                                        title={fl.title}
                                        onClick={() =>
                                          patchStep(step.id, {
                                            flags: { ...step.flags, [fl.key]: !step.flags[fl.key] },
                                          })
                                        }
                                        className={cn(
                                          "focus-ring h-5.5 cursor-pointer rounded-xs border px-1.5 font-mono text-[11px] transition-colors",
                                          step.flags[fl.key]
                                            ? "border-sky/50 bg-sky/15 font-bold text-sky-text"
                                            : "border-line bg-transparent text-ink-faint hover:text-ink",
                                        )}
                                      >
                                        {fl.key}
                                      </button>
                                    ))
                                  : null}
                              </div>
                            </div>
                            <input
                              id={`pat-${step.id}`}
                              type="text"
                              value={step.pattern}
                              spellCheck={false}
                              placeholder={step.isRegex ? "输入正则表达式，如 \\[.+?\\]" : "输入要查找的文字"}
                              onChange={(e) => patchStep(step.id, { pattern: e.target.value })}
                              className={cn(FIELD_CLS, "font-mono")}
                            />
                            {stat?.error ? <p className="m-0 text-micro text-ember">{stat.error}</p> : null}
                          </div>

                          <div className="grid gap-1.5">
                            <label htmlFor={`rep-${step.id}`} className="text-micro text-ink-muted">
                              替换为（留空即删除{step.isRegex ? "，支持 $1、\\n" : ""}）
                            </label>
                            <input
                              id={`rep-${step.id}`}
                              type="text"
                              value={step.replacement}
                              spellCheck={false}
                              placeholder="留空表示删除命中内容"
                              onChange={(e) => patchStep(step.id, { replacement: e.target.value })}
                              className={cn(FIELD_CLS, "font-mono")}
                            />
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {REGEX_SNIPPETS.map((sn) => (
                              <button
                                key={sn.label}
                                type="button"
                                onClick={() =>
                                  patchStep(step.id, {
                                    isRegex: true,
                                    pattern: sn.pattern,
                                    replacement: sn.replacement,
                                    flags: { ...step.flags, ...sn.flags },
                                  })
                                }
                                className="focus-ring cursor-pointer rounded-xs border-0 bg-mist-strong/60 px-1.5 py-0.5 text-[11px] text-ink-faint transition-colors hover:bg-mist-strong hover:text-ink"
                              >
                                {sn.label}
                              </button>
                            ))}
                          </div>
                        </>
                      ) : step.type === "whitespace" ? (
                        <div className="grid gap-2">
                          <Switch label="去除每行首尾空白" checked={step.trimLines} onCheckedChange={(v) => patchStep(step.id, { trimLines: v })} />
                          <Switch label="删除所有空行" checked={step.removeEmpty} onCheckedChange={(v) => patchStep(step.id, { removeEmpty: v })} />
                          <Switch
                            label="连续空行合并为单空行"
                            checked={step.collapseEmpty}
                            onCheckedChange={(v) => patchStep(step.id, { collapseEmpty: v })}
                          />
                          <Switch
                            label="多个连续空格合为一个"
                            checked={step.collapseSpaces}
                            onCheckedChange={(v) => patchStep(step.id, { collapseSpaces: v })}
                          />
                        </div>
                      ) : step.type === "lines" ? (
                        <div className="grid gap-2.5">
                          <Switch label="去除重复行" checked={step.dedupe} onCheckedChange={(v) => patchStep(step.id, { dedupe: v })} />
                          <Switch label="行首自动加序号 (1. 2. …)" checked={step.numberLines} onCheckedChange={(v) => patchStep(step.id, { numberLines: v })} />
                          <div className="grid gap-1">
                            <label htmlFor={`sort-${step.id}`} className="text-micro text-ink-muted">
                              行排序
                            </label>
                            <select
                              id={`sort-${step.id}`}
                              value={step.sort}
                              onChange={(e) => patchStep(step.id, { sort: e.target.value as LineSortMode })}
                              className={FIELD_CLS}
                            >
                              <option value="none" className="bg-[#0e0e0e] text-ink">
                                保持原顺序
                              </option>
                              <option value="asc" className="bg-[#0e0e0e] text-ink">
                                A → Z 升序
                              </option>
                              <option value="desc" className="bg-[#0e0e0e] text-ink">
                                Z → A 降序
                              </option>
                              <option value="len" className="bg-[#0e0e0e] text-ink">
                                按字数由短到长
                              </option>
                              <option value="rev" className="bg-[#0e0e0e] text-ink">
                                倒序反转
                              </option>
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              aria-label="行前缀"
                              value={step.prefix}
                              placeholder="行前缀"
                              onChange={(e) => patchStep(step.id, { prefix: e.target.value })}
                              className={FIELD_CLS}
                            />
                            <input
                              type="text"
                              aria-label="行后缀"
                              value={step.suffix}
                              placeholder="行后缀"
                              onChange={(e) => patchStep(step.id, { suffix: e.target.value })}
                              className={FIELD_CLS}
                            />
                          </div>
                        </div>
                      ) : step.type === "filter" ? (
                        <div className="grid gap-2">
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="过滤方式"
                              value={step.mode}
                              onChange={(e) => patchStep(step.id, { mode: e.target.value as "keep" | "drop" })}
                              className={cn(FIELD_CLS, "flex-1")}
                            >
                              <option value="keep" className="bg-[#0e0e0e] text-ink">
                                仅保留包含该内容的行
                              </option>
                              <option value="drop" className="bg-[#0e0e0e] text-ink">
                                删除包含该内容的行
                              </option>
                            </select>
                            <button
                              type="button"
                              aria-pressed={step.isRegex}
                              title="使用正则表达式"
                              onClick={() => patchStep(step.id, { isRegex: !step.isRegex })}
                              className={cn(
                                "focus-ring h-8 cursor-pointer rounded-sm border px-2 font-mono text-micro transition-colors",
                                step.isRegex
                                  ? "border-sky/50 bg-sky/15 font-bold text-sky-text"
                                  : "border-line bg-transparent text-ink-faint hover:text-ink",
                              )}
                            >
                              .*
                            </button>
                          </div>
                          <input
                            type="text"
                            aria-label="过滤关键词"
                            value={step.query}
                            spellCheck={false}
                            placeholder={step.isRegex ? "输入正则表达式" : "输入关键词"}
                            onChange={(e) => patchStep(step.id, { query: e.target.value })}
                            className={cn(FIELD_CLS, "font-mono")}
                          />
                          {stat?.error ? <p className="m-0 text-micro text-ember">{stat.error}</p> : null}
                        </div>
                      ) : step.type === "typography" ? (
                        <div className="grid gap-2">
                          <Switch label="中英文与数字间加空格" checked={step.panguSpace} onCheckedChange={(v) => patchStep(step.id, { panguSpace: v })} />
                          <Switch label="全角字母数字转半角" checked={step.fullToHalf} onCheckedChange={(v) => patchStep(step.id, { fullToHalf: v })} />
                          <div className="grid gap-1 pt-0.5">
                            <label htmlFor={`case-${step.id}`} className="text-micro text-ink-muted">
                              英文大小写
                            </label>
                            <select
                              id={`case-${step.id}`}
                              value={step.caseMode}
                              onChange={(e) => patchStep(step.id, { caseMode: e.target.value as CaseMode })}
                              className={FIELD_CLS}
                            >
                              <option value="none" className="bg-[#0e0e0e] text-ink">
                                不改动
                              </option>
                              <option value="upper" className="bg-[#0e0e0e] text-ink">
                                全部大写
                              </option>
                              <option value="lower" className="bg-[#0e0e0e] text-ink">
                                全部小写
                              </option>
                            </select>
                          </div>
                        </div>
                      ) : (
                        <div className="grid gap-2">
                          <select
                            aria-label="提取类型"
                            value={step.kind}
                            onChange={(e) => patchStep(step.id, { kind: e.target.value as ExtractKind })}
                            className={FIELD_CLS}
                          >
                            <option value="url" className="bg-[#0e0e0e] text-ink">
                              提取全部网址 (URL)
                            </option>
                            <option value="email" className="bg-[#0e0e0e] text-ink">
                              提取全部邮箱
                            </option>
                            <option value="phone" className="bg-[#0e0e0e] text-ink">
                              提取中国大陆手机号
                            </option>
                            <option value="number" className="bg-[#0e0e0e] text-ink">
                              提取全部数字
                            </option>
                            <option value="custom" className="bg-[#0e0e0e] text-ink">
                              自定义正则提取
                            </option>
                          </select>
                          {step.kind === "custom" ? (
                            <input
                              type="text"
                              aria-label="自定义提取正则"
                              value={step.customPattern}
                              spellCheck={false}
                              placeholder="输入正则表达式"
                              onChange={(e) => patchStep(step.id, { customPattern: e.target.value })}
                              className={cn(FIELD_CLS, "font-mono")}
                            />
                          ) : null}
                          <Switch label="提取结果去重" checked={step.dedupe} onCheckedChange={(v) => patchStep(step.id, { dedupe: v })} />
                          {stat?.error ? <p className="m-0 text-micro text-ember">{stat.error}</p> : null}
                        </div>
                      )}
                      {steps.length > 1 ? (
                        <div className="flex items-center justify-end gap-1 border-t border-line/50 pt-2">
                          <button
                            type="button"
                            aria-label={`上移步骤 ${idx + 1}`}
                            disabled={idx === 0}
                            onClick={() => moveStep(idx, -1)}
                            className="focus-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-xs border-0 bg-transparent px-1.5 text-[11px] text-ink-faint hover:bg-mist-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowUp aria-hidden className="size-3" />
                            上移
                          </button>
                          <button
                            type="button"
                            aria-label={`下移步骤 ${idx + 1}`}
                            disabled={idx === steps.length - 1}
                            onClick={() => moveStep(idx, 1)}
                            className="focus-ring inline-flex h-6 cursor-pointer items-center gap-1 rounded-xs border-0 bg-transparent px-1.5 text-[11px] text-ink-faint hover:bg-mist-strong hover:text-ink disabled:cursor-not-allowed disabled:opacity-25"
                          >
                            <ArrowDown aria-hidden className="size-3" />
                            下移
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ControlGroup title="添加规则步骤">
        <div className="grid grid-cols-2 gap-1.5">
          {ADD_OPTIONS.map((opt) => (
            <button
              key={opt.type}
              type="button"
              onClick={() => setSteps((prev) => [...prev, createRuleStep(opt.type, newId())])}
              className="focus-ring flex cursor-pointer items-center gap-1.5 rounded-sm border border-dashed border-line-strong bg-transparent px-2.5 py-2 text-left text-micro text-ink-muted transition-colors duration-(--dur-quick) hover:border-solid hover:bg-mist hover:text-ink"
            >
              <span aria-hidden className="font-mono text-ink-faint">
                {opt.badge}
              </span>
              <span className="truncate">{opt.label}</span>
              <Plus aria-hidden className="ml-auto size-3 flex-none opacity-60" />
            </button>
          ))}
        </div>
      </ControlGroup>

      <div className="flex items-center justify-between gap-2 border-t border-line pt-4">
        <div className="grid gap-0.5 text-micro text-ink-faint">
          <span className="inline-flex items-center gap-1 font-bold text-ink">
            <Sparkles aria-hidden className="size-3" />
            本地清洗 → AI 接力
          </span>
          <span>把清洗结果直接作为输入发给 AI</span>
        </div>
        <Button size="sm" variant="ghost" disabled={!hasFiles} onClick={onSendToAi} className="border border-line bg-mist text-ink hover:bg-mist-strong">
          送给 AI
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
}
