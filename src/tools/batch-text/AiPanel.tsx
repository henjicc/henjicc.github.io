import { Settings2 } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { Button } from "~/ui/button";
import { Slider } from "~/ui/slider";
import { toast } from "~/ui/sonner";
import { Switch } from "~/ui/switch";
import { TextField } from "~/ui/text-field";
import { ENDPOINT_MESSAGES, type ApiConfig, type EndpointProblem } from "./logic/api";
import { previewText } from "./logic/files";
import { hasPlaceholder, type PromptTemplate } from "./logic/prompt";
import { useKeys, useSession, useSettings } from "./store";
import { NO_PLACEHOLDER } from "./TemplateDialog";

/** 控制栏里的扁平单选列表：去掉套娃卡片框，仅以轻盈底色与圆点标识当前选中项。 */
function ChoiceList({
  label,
  value,
  onValueChange,
  options,
}: {
  label: string;
  value: string;
  onValueChange: (id: string) => void;
  options: { id: string; name: string; detail: string }[];
}) {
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

export function AiPanel({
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
}: {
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
}) {
  const { activeConfigId, activeTemplateId, preCleanBeforeAi } = useSettings();
  const { remember } = useKeys();
  const { running, concurrency } = useSession();

  return (
    <div className="grid content-start gap-6">
      <ControlGroup title="接口">
        <ChoiceList
          label="接口配置"
          value={activeConfigId}
          onValueChange={(id) => useSettings.setState({ activeConfigId: id })}
          options={configs.map((c) => ({ id: c.id, name: c.name, detail: c.model || "还没填模型" }))}
        />
        {endpointProblem && endpointProblem !== "empty" ? <p className="m-0 text-caption text-ember">{ENDPOINT_MESSAGES[endpointProblem]}</p> : null}
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={onOpenConfig}>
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
          <Button size="sm" disabled={testing || !config} onClick={onTestConnection}>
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
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={onOpenTemplate}>
          <Settings2 aria-hidden />
          管理模板
        </Button>
      </ControlGroup>

      <ControlGroup title="运行">
        <Switch
          label="发送前先应用本地规则清洗"
          checked={preCleanBeforeAi}
          onCheckedChange={(v) => useSettings.setState({ preCleanBeforeAi: v })}
        />
        <Slider
          label="同时处理"
          min={1}
          max={5}
          unit=" 个"
          value={concurrency}
          disabled={running}
          onValueChange={(v) => useSession.setState({ concurrency: v })}
        />
      </ControlGroup>
    </div>
  );
}
