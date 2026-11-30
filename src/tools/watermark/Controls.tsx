import { Grid3x3, ImageIcon, LayoutGrid, Palette, RotateCcw, Settings, Type } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { platform } from "~/platform";
import { useIsMobile } from "~/shell/media";
import { ControlGroup } from "~/shell/tool/ControlGroup";
import { Button } from "~/ui/button";
import { fieldBox } from "~/ui/input";
import { cn } from "~/ui/lib/utils";
import { Segmented } from "~/ui/segmented";
import { Slider } from "~/ui/slider";
import { toast } from "~/ui/sonner";
import { Swatches } from "~/ui/swatches";
import { Switch } from "~/ui/switch";
import { TextField } from "~/ui/text-field";
import { Textarea } from "~/ui/textarea";
import { chooseMarkImage, patchSettings, saveAsDefaults, setUnit, updateSettings } from "./actions";
import { isWebGpuAvailable } from "./gpu-render";
import { singleCenter } from "./logic/plan";
import { LibraryFullError } from "./logic/presets";
import {
  applyPosition,
  CELL_NAMES,
  CELLS,
  FONTS,
  LOCAL_FONT_PREFIX,
  MAX_TEXT_LENGTH,
  OFFSET_RANGE,
  ROTATION_RANGE,
  SIZE_RANGE,
  SPACING_RANGE,
  type Cell,
  type ExportFormat,
  type FontId,
  type MarkSettings,
} from "./logic/settings";
import { libraryError, Presets } from "./Presets";
import { useApp, useDraft, useLibrary, useLiveMark, type ImageItem } from "./store";

type TabId = "content" | "position" | "style" | "settings";

const TABS = [
  { id: "content", label: "内容", icon: Type },
  { id: "position", label: "位置", icon: Grid3x3 },
  { id: "style", label: "样式", icon: Palette },
  { id: "settings", label: "设置", icon: Settings },
] as const;

// 水印颜色是用户要用的内容色，不是界面颜色
const COLORS = [
  { value: "#ffffff", name: "白" },
  { value: "#111111", name: "黑" },
  { value: "#06b6ff", name: "天光" },
  { value: "#f2bb55", name: "琥珀" },
  { value: "#e5484d", name: "红" },
] as const;

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: "auto", label: "自动" },
  { value: "jpeg", label: "JPEG" },
  { value: "png", label: "PNG" },
  { value: "webp", label: "WebP" },
];

function formatSigned(v: number) {
  const rounded = Math.round(v * 10) / 10;
  return rounded > 0 ? `+${rounded}%` : `${rounded}%`;
}

function PositionGrid({
  cell,
  offsetX,
  offsetY,
  rotation,
  item,
  onSelect,
  onResetOffset,
}: {
  cell: Cell;
  offsetX: number;
  offsetY: number;
  rotation: number;
  item: ImageItem | null;
  onSelect: (cell: Cell) => void;
  onResetOffset: () => void;
}) {
  // 仅九宫格示意图订阅手势实时态，让落点随画布直拖丝滑同步，同时不触发整栏重渲染
  const live = useLiveMark((s) => s.draft);
  const activeCell = live && live.position !== "tile" ? live.position : cell;
  const activeOffsetX = live ? live.offsetX : offsetX;
  const activeOffsetY = live ? live.offsetY : offsetY;
  const activeRotation = live ? live.rotation : rotation;
  const hasOffset = Math.abs(activeOffsetX) > 0.01 || Math.abs(activeOffsetY) > 0.01;

  // 在 16:10 构图框里同步反映真实偏移后的水印落点
  const dot = useMemo(() => {
    const w = item?.width ?? 1600;
    const h = item?.height ?? 1000;
    const rad = (activeRotation * Math.PI) / 180;
    const c = singleCenter(w, h, w * 0.14, h * 0.08, rad, activeCell, activeOffsetX, activeOffsetY);
    const clamp = (v: number) => Math.min(93, Math.max(7, v));
    return { x: clamp((c.x / w) * 100), y: clamp((c.y / h) * 100) };
  }, [item?.width, item?.height, activeRotation, activeCell, activeOffsetX, activeOffsetY]);

  return (
    <div className="grid gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-caption font-bold text-ink">{CELL_NAMES[activeCell]}</span>
          <span className="font-num text-micro text-ink-muted tabular-nums">
            {hasOffset ? `${formatSigned(activeOffsetX)}, ${formatSigned(activeOffsetY)}` : "无偏移"}
          </span>
        </div>
        {hasOffset ? (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-micro" onClick={onResetOffset}>
            <RotateCcw aria-hidden className="size-3" />
            归零偏移
          </Button>
        ) : null}
      </div>

      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md border border-line-strong bg-[#090909]">
        {/* 三分构图辅助线 */}
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-line" />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-line" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-line" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-line" />

        <RadioGroup.Root
          aria-label="九宫格位置"
          value={activeCell}
          onValueChange={(v) => onSelect(v as Cell)}
          orientation="horizontal"
          loop
          className="relative grid size-full grid-cols-3 grid-rows-3"
        >
          {CELLS.map((c) => (
            <RadioGroup.Item
              key={c}
              value={c}
              aria-label={CELL_NAMES[c]}
              className="group grid cursor-pointer place-items-center border-0 bg-transparent p-0 transition-colors duration-(--dur-quick) ease-out hover:bg-mist focus-visible:z-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-ring data-[state=checked]:bg-ink/[0.08]"
            >
              <i
                aria-hidden
                className="size-1.5 rounded-full bg-ink-faint/50 transition-[background-color,scale] duration-(--dur-quick) ease-out group-hover:scale-125 group-hover:bg-ink-muted group-data-[state=checked]:bg-ink/35"
              />
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>

        {/* 实时水印落点指示器（与画布直拖 1:1 同步） */}
        <span
          aria-hidden
          style={{ left: `${dot.x}%`, top: `${dot.y}%`, rotate: `${Math.max(-60, Math.min(60, activeRotation))}deg` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-3 w-7 items-center justify-center rounded-[3px] border border-ink/80 bg-ink/25 shadow-[0_0_10px_rgba(255,255,255,0.22)]"
        >
          <span className="h-[2px] w-3.5 rounded-full bg-ink" />
        </span>
      </div>

      <p className="m-0 text-micro text-ink-faint">画布上按住拖动移动，滚轮缩放，Shift + 滚轮旋转</p>
    </div>
  );
}

type LocalFontData = { family: string };
type FontWindow = Window & { queryLocalFonts?: () => Promise<LocalFontData[]> };

function FontPicker({ font, onChange }: { font: string; onChange: (font: string) => void }) {
  const [localFonts, setLocalFonts] = useState<string[] | null>(null);
  const canQuery = typeof window !== "undefined" && "queryLocalFonts" in window;
  const isLocal = font.startsWith(LOCAL_FONT_PREFIX);

  async function loadLocal() {
    try {
      const fonts = await (window as FontWindow).queryLocalFonts!();
      const families = [...new Set(fonts.map((f) => f.family).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      setLocalFonts(families);
      if (families[0] && !isLocal) onChange(LOCAL_FONT_PREFIX + families[0]);
    } catch {
      toast.error("没拿到本机字体，浏览器需要你允许访问字体");
    }
  }

  const options = localFonts ?? (isLocal ? [font.slice(LOCAL_FONT_PREFIX.length)] : null);
  return (
    <div className="grid gap-2">
      <span id="wm-font" className="text-ui text-ink">
        字体
      </span>
      <Segmented<FontId>
        label="字体"
        block
        value={(isLocal ? "" : font) as FontId}
        onValueChange={onChange}
        options={(Object.keys(FONTS) as FontId[]).map((id) => ({ value: id, label: FONTS[id].label }))}
      />
      {options ? (
        <select
          aria-labelledby="wm-font"
          value={isLocal ? font : ""}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className={cn(fieldBox, "h-10 px-2")}
        >
          {isLocal ? null : <option value="">本机字体</option>}
          {options.map((family) => (
            <option key={family} value={LOCAL_FONT_PREFIX + family}>
              {family}
            </option>
          ))}
        </select>
      ) : canQuery ? (
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => void loadLocal()}>
          使用本机字体
        </Button>
      ) : null}
    </div>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const valid = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
  return (
    <div className="grid gap-2">
      <span className="text-ui text-ink">颜色</span>
      <div className="flex flex-wrap items-center gap-2">
        <Swatches label="颜色" value={value.toLowerCase()} onValueChange={onChange} colors={COLORS} />
        <label className="focus-within:outline-focus-ring relative grid size-8 cursor-pointer place-items-center rounded-sm border border-line-strong bg-surface-raised text-ink-muted focus-within:outline-2 focus-within:outline-offset-2">
          <Palette aria-hidden className="size-4" />
          <input type="color" aria-label="选择其他颜色" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
      </div>
      <TextField
        label="色值"
        value={draft ?? value}
        spellCheck={false}
        maxLength={7}
        error={draft !== null && !valid(draft) ? "写成 # 加 6 位十六进制，如 #FFFFFF" : undefined}
        onChange={(v) => {
          const next = v.startsWith("#") ? v : `#${v}`;
          setDraft(next);
          if (valid(next)) onChange(next.toLowerCase());
        }}
        onBlur={() => setDraft(null)}
      />
    </div>
  );
}

function MarkImagePicker() {
  const markId = useDraft((d) => d.current.markId);
  const mark = useLibrary((l) => (markId ? l.marks[markId] : undefined));
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-3">
      {mark ? (
        <div className="flex items-center gap-3">
          <img src={mark.dataUrl} alt="" className="size-12 flex-none rounded-sm bg-surface-sunken object-contain" />
          <span className="min-w-0 flex-1 truncate text-ui">{mark.name}</span>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => input.current?.click()}>
          <ImageIcon aria-hidden />
          {mark ? "更换图片" : "选择水印图片"}
        </Button>
        {mark ? (
          <Button size="sm" variant="ghost" onClick={() => patchSettings({ markId: null })}>
            移除图片
          </Button>
        ) : null}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/*,.svg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            chooseMarkImage(f).catch((error: unknown) =>
              error instanceof LibraryFullError ? libraryError(error, "水印图片没存上") : toast.error("这张图片打不开，换一张 PNG 或 SVG 试试"),
            );
        }}
      />
    </div>
  );
}

function OffsetSliders({ offsetX, offsetY }: { offsetX: number; offsetY: number }) {
  const live = useLiveMark((s) => s.draft);
  return (
    <>
      <Slider label="向右偏移" editable unit="%" step={0.1} {...OFFSET_RANGE} value={live ? live.offsetX : offsetX} resetValue={0} onValueChange={(v) => patchSettings({ offsetX: v })} />
      <Slider label="向下偏移" editable unit="%" step={0.1} {...OFFSET_RANGE} value={live ? live.offsetY : offsetY} resetValue={0} onValueChange={(v) => patchSettings({ offsetY: v })} />
    </>
  );
}

function TransformSliders({
  size,
  rotation,
  unit,
  defaultSize,
  defaultRotation,
}: {
  size: number;
  rotation: number;
  unit: "percent" | "px";
  defaultSize: number;
  defaultRotation: number;
}) {
  const live = useLiveMark((s) => s.draft);
  const sizeRange = SIZE_RANGE[unit];
  return (
    <>
      <Slider
        label="大小"
        editable
        unit={unit === "percent" ? "%" : " px"}
        {...sizeRange}
        step={unit === "percent" ? 0.1 : 1}
        value={live ? live.size : size}
        resetValue={Math.min(sizeRange.max, Math.max(sizeRange.min, defaultSize))}
        onValueChange={(v) => patchSettings({ size: v })}
      />
      <Slider
        label="旋转"
        editable
        unit="°"
        {...ROTATION_RANGE}
        value={live ? live.rotation : rotation}
        resetValue={defaultRotation}
        onValueChange={(v) => patchSettings({ rotation: v })}
      />
    </>
  );
}

function RenderEngineRow() {
  const [gpu, setGpu] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void isWebGpuAvailable().then((ok) => live && setGpu(ok));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="flex items-center justify-between border-t border-line pt-4 text-caption">
      <span className="text-ink-muted">渲染引擎</span>
      <span className="inline-flex items-center gap-1.5 font-num text-ink-muted">
        <i aria-hidden className={cn("size-1.5 rounded-full", gpu ? "bg-moss" : "bg-ink-faint")} />
        {gpu === null ? "检测中" : gpu ? "WebGPU 加速" : "Canvas 2D"}
      </span>
    </div>
  );
}

export function Controls({ settings, item }: { settings: MarkSettings; item: ImageItem | null }) {
  const { unit, useFilename, format, quality, defaults } = useApp();
  const [tab, setTab] = useState<TabId>("content");
  const mobile = useIsMobile();
  const idPrefix = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const s = settings;
  const tile = s.position === "tile";

  function onTabKeyDown(e: React.KeyboardEvent, idx: number) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = (idx + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
    setTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className={cn(mobile ? "grid content-start gap-5" : "flex min-h-0 flex-1 flex-col")}>
      {/* 顶部分类轻分页（无卡片框，仅底部细下划线指示当前分类） */}
      <div
        role="tablist"
        aria-label="参数分类"
        className={cn(
          "flex flex-none items-stretch border-b border-line",
          mobile ? "-mx-5 px-3" : "px-3",
        )}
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
                "focus-ring relative flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 border-0 bg-transparent px-1.5 text-[13px] transition-colors duration-(--dur-quick) ease-out select-none",
                active ? "font-bold text-ink" : "text-ink-faint hover:text-ink-muted",
              )}
            >
              <Icon aria-hidden className="size-3.5 flex-none" />
              <span>{t.label}</span>
              <span
                aria-hidden
                className={cn(
                  "pointer-events-none absolute right-2 bottom-0 left-2 h-[2px] rounded-full bg-ink transition-[opacity,scale] duration-(--dur-quick) ease-out",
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
        {tab === "content" ? (
          <>
            <ControlGroup title="水印类型">
              <Segmented
                label="水印类型"
                block
                value={s.type}
                onValueChange={(type) => patchSettings({ type })}
                options={[
                  { value: "text", label: "文字", icon: Type },
                  { value: "image", label: "图片", icon: ImageIcon },
                ]}
              />
            </ControlGroup>

            <ControlGroup title="水印内容">
              {s.type === "text" ? (
                <div className="grid gap-3">
                  <label htmlFor="wm-text" className="sr-only">
                    水印内容
                  </label>
                  <Textarea
                    id="wm-text"
                    rows={3}
                    className="min-h-24"
                    value={s.text}
                    maxLength={MAX_TEXT_LENGTH}
                    spellCheck={false}
                    onChange={(e) => patchSettings({ text: e.target.value })}
                  />
                  <Switch label="用文件名作水印文字" checked={useFilename} onCheckedChange={(v) => useApp.setState({ useFilename: v })} />
                </div>
              ) : (
                <MarkImagePicker />
              )}
            </ControlGroup>
          </>
        ) : null}

        {tab === "position" ? (
          <>
            <ControlGroup title="排布方式">
              <Segmented
                label="排布方式"
                block
                value={tile ? "tile" : "grid"}
                onValueChange={(v) => updateSettings(applyPosition(s, v === "tile" ? "tile" : "center"))}
                options={[
                  { value: "grid", label: "九宫格", icon: Grid3x3 },
                  { value: "tile", label: "整张平铺", icon: LayoutGrid },
                ]}
              />
            </ControlGroup>

            {tile ? (
              <>
                <ControlGroup title="平铺间距">
                  <Slider label="水平间隔" editable unit="%" {...SPACING_RANGE} value={s.spacingX} resetValue={defaults.spacingX} onValueChange={(spacingX) => patchSettings({ spacingX })} />
                  <Slider label="垂直间隔" editable unit="%" {...SPACING_RANGE} value={s.spacingY} resetValue={defaults.spacingY} onValueChange={(spacingY) => patchSettings({ spacingY })} />
                </ControlGroup>
                <ControlGroup title="网格偏移">
                  <OffsetSliders offsetX={s.offsetX} offsetY={s.offsetY} />
                  <p className="m-0 text-micro text-ink-faint">画布任意处按住拖动无限平移，滚轮缩放，Shift + 滚轮旋转</p>
                </ControlGroup>
              </>
            ) : (
              <>
                <ControlGroup title="九宫格位置">
                  <PositionGrid
                    cell={s.position === "tile" ? "center" : s.position}
                    offsetX={s.offsetX}
                    offsetY={s.offsetY}
                    rotation={s.rotation}
                    item={item}
                    onSelect={(c) => updateSettings(applyPosition(s, c))}
                    onResetOffset={() => patchSettings({ offsetX: 0, offsetY: 0 })}
                  />
                </ControlGroup>
                <ControlGroup title="微调偏移">
                  <OffsetSliders offsetX={s.offsetX} offsetY={s.offsetY} />
                </ControlGroup>
              </>
            )}
          </>
        ) : null}

        {tab === "style" ? (
          <>
            <ControlGroup title="外观">
              <TransformSliders size={s.size} rotation={s.rotation} unit={unit} defaultSize={defaults.size} defaultRotation={defaults.rotation} />
              <Slider
                label="不透明度"
                editable
                unit="%"
                min={10}
                max={100}
                value={Math.round(s.opacity * 100)}
                resetValue={Math.round(defaults.opacity * 100)}
                onValueChange={(v) => patchSettings({ opacity: v / 100 })}
              />
            </ControlGroup>

            {s.type === "text" ? (
              <ControlGroup title="文字样式">
                <ColorPicker value={s.color} onChange={(color) => patchSettings({ color })} />
                <FontPicker font={s.font} onChange={(font) => patchSettings({ font })} />
              </ControlGroup>
            ) : null}
          </>
        ) : null}

        {tab === "settings" ? (
          <>
            <Presets />

            <ControlGroup title="导出">
              {platform.kind === "toy" ? (
                <p className="m-0 text-caption text-ink-muted">存到相册时统一存为 JPEG</p>
              ) : (
                <>
                  <Segmented label="导出格式" block value={format} onValueChange={(v) => useApp.setState({ format: v })} options={FORMATS} />
                  {format === "png" ? null : (
                    <Slider
                      label="质量"
                      editable
                      unit="%"
                      min={10}
                      max={100}
                      step={5}
                      value={Math.round(quality * 100)}
                      resetValue={95}
                      onValueChange={(v) => useApp.setState({ quality: v / 100 })}
                    />
                  )}
                </>
              )}
            </ControlGroup>

            <ControlGroup title="偏好">
              <div className="grid gap-2">
                <span className="text-ui text-ink">大小按</span>
                <Segmented
                  label="大小按"
                  block
                  value={unit}
                  onValueChange={setUnit}
                  options={[
                    { value: "percent", label: "图片宽度比例" },
                    { value: "px", label: "像素" },
                  ]}
                />
              </div>
              <Button
                size="sm"
                className="justify-self-start"
                onClick={() => {
                  saveAsDefaults();
                  toast.success("已把当前设置设为默认");
                }}
              >
                设为默认
              </Button>
              <RenderEngineRow />
            </ControlGroup>
          </>
        ) : null}
      </div>
    </div>
  );
}
