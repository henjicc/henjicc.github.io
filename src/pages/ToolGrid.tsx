import type { ReactNode } from "react";
import { isToy } from "~/shell/env";
import { toolPath } from "~/tools/lookup";
import { tools } from "~/tools/registry";
import { cn } from "~/ui/lib/utils";
import { ToolCard } from "~/ui/tool-card";
import { sceneUrl } from "./scene";

/** 水印工具微场景：雾林画幅 + 取景框角标 + 九宫格锚点，悬停时“痕继”印记游移并点亮取景框。 */
function WatermarkStage() {
  return (
    <div
      className="relative z-1 aspect-16/10 w-[82%] overflow-hidden rounded-sm border border-line-strong bg-cover bg-[center_34%] shadow-[0_10px_28px_rgba(0,0,0,0.42)]"
      style={{ backgroundImage: `url(${sceneUrl})` }}
    >
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[rgba(8,15,12,0.12)] to-[rgba(8,15,12,0.58)]" />
      {/* 极细四角取景线，悬停微亮 */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-2 left-2 size-2.5 rounded-tl-[3px] border-t border-l border-[rgba(255,255,255,0.3)] transition-colors duration-(--dur-base) group-hover:border-sky"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-2 right-2 size-2.5 rounded-tr-[3px] border-t border-r border-[rgba(255,255,255,0.3)] transition-colors duration-(--dur-base) group-hover:border-sky"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute bottom-2 left-2 size-2.5 rounded-bl-[3px] border-b border-l border-[rgba(255,255,255,0.3)] transition-colors duration-(--dur-base) group-hover:border-sky"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute right-2 bottom-2 size-2.5 rounded-br-[3px] border-r border-b border-[rgba(255,255,255,0.3)] transition-colors duration-(--dur-base) group-hover:border-sky"
      />
      {/* 九宫格锚点 */}
      <div aria-hidden className="absolute inset-3 grid grid-cols-3 grid-rows-3 place-items-center">
        {Array.from({ length: 9 }, (_, i) => (
          <i
            key={i}
            className={cn(
              "block size-1 rounded-full bg-[rgba(255,255,255,0.32)] transition-[transform,background-color] duration-(--dur-base) ease-out",
              i === 4 && "group-hover:scale-150 group-hover:bg-sky",
            )}
          />
        ))}
      </div>
      {/* 悬浮玻璃水印标，悬停从右下角轻盈滑向中心 */}
      <span className="absolute right-3 bottom-2.5 rounded-[5px] border border-[rgba(255,255,255,0.24)] bg-[rgba(8,15,12,0.58)] px-2 py-0.5 text-[11px] font-semibold tracking-[0.04em] text-on-scene backdrop-blur-sm transition-[transform,border-color] duration-(--dur-gentle) ease-out group-hover:-translate-x-[58%] group-hover:-translate-y-[96%] group-hover:border-sky/80">
        痕继
      </span>
    </div>
  );
}

/** 随机抽取微场景：景深滚动名单槽，5 项奇数排布让当前项居中落进锁定框，悬停时平滑上推一整行锁定下一项。 */
function RandomPickerStage() {
  return (
    <div className="relative z-1 flex h-[78%] w-[82%] flex-col items-center justify-center overflow-hidden rounded-sm border border-line bg-ground/90">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-1 h-7 bg-gradient-to-b from-ground to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-1 h-7 bg-gradient-to-t from-ground to-transparent" />
      {/* 居中锁定框：与每一行 28px 高严格同心 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-3 h-7.5 rounded-sm border border-sky/30 bg-sky/7 transition-[border-color,background-color] duration-(--dur-base) ease-out group-hover:border-sky/75 group-hover:bg-sky/12"
      />
      <div className="flex flex-col items-center transition-transform duration-(--dur-scene) ease-out group-hover:-translate-y-7">
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">顾安</span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">林屿</span>
        <span className="flex h-7 items-center text-[15px] font-semibold text-ink transition-[color,font-size] duration-(--dur-base) group-hover:text-[12.5px] group-hover:font-normal group-hover:text-ink-faint">
          陈声
        </span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint transition-[color,font-size] duration-(--dur-base) group-hover:text-[15px] group-hover:font-semibold group-hover:text-sky-text">
          周起
        </span>
        <span className="flex h-7 items-center text-[12.5px] text-ink-faint">沈溪</span>
      </div>
    </div>
  );
}

/** 批量文本处理微场景：双层文稿卡片，悬停时右侧梳理出规整段落并掠过一道微光。 */
function BatchTextStage() {
  return (
    <div className="relative z-1 grid h-[76%] w-[84%] grid-cols-[1fr_20px_1fr] items-center gap-2">
      <div className="flex h-full flex-col justify-center gap-2 rounded-sm border border-line bg-ground/90 p-3">
        <i className="block h-1.25 w-[92%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[68%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[84%] rounded-full bg-line-strong" />
        <i className="block h-1.25 w-[48%] rounded-full bg-line-strong" />
      </div>
      <span
        aria-hidden
        className="justify-self-center text-[13px] text-ink-faint transition-[color,transform] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:text-sky-text"
      >
        →
      </span>
      <div className="relative flex h-full flex-col justify-center gap-2 overflow-hidden rounded-sm border border-line bg-ground/90 p-3 transition-colors duration-(--dur-base) group-hover:border-sky/40">
        <i className="block h-1.25 w-[86%] rounded-full bg-sky/40 transition-colors duration-(--dur-base) group-hover:bg-sky/85" />
        <i className="block h-1.25 w-[86%] rounded-full bg-sky/40 transition-colors duration-(--dur-base) group-hover:bg-sky/85" />
        <i className="block h-1.25 w-[62%] rounded-full bg-sky/40 transition-colors duration-(--dur-base) group-hover:bg-sky/85" />
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -translate-x-full bg-gradient-to-r from-transparent via-sky/20 to-transparent opacity-0 group-hover:animate-[scan-sweep_900ms_var(--ease-out)_both]"
        />
      </div>
    </div>
  );
}

const toolStages: Record<string, () => ReactNode> = {
  watermark: () => <WatermarkStage />,
  "random-picker": () => <RandomPickerStage />,
  "batch-text": () => <BatchTextStage />,
};

/**
 * 情绪网格工具展区：桌面 3 列自适应（TOY 两个工具时 2 列居中），每张卡片带微场景橱窗。
 * 未来工具数量增加到 6、9、12 个时按同一网格节奏自然延展，新工具不写自定义微场景也会自动渲染聚光图标窗。
 */
export function ToolGrid({ className }: { className?: string }) {
  return (
    <div className={cn("grid grid-cols-1 gap-5 sm:grid-cols-2 md:gap-6", !isToy && "lg:grid-cols-3", className)}>
      {tools.map((t, idx) => (
        <ToolCard
          key={t.id}
          id={t.id}
          name={t.name}
          summary={t.summary}
          icon={t.icon}
          status={t.status}
          to={t.status === "live" ? (isToy ? `/tools/${t.id}` : toolPath(t.id)) : undefined}
          stage={toolStages[t.id]?.()}
          meta={t.local === false ? "自备模型接口" : "浏览器本地"}
          className="animate-mist-in"
          style={{ animationDelay: `${Math.min(idx * 60, 240)}ms` }}
        />
      ))}
    </div>
  );
}
