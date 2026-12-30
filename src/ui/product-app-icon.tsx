import { HenjiAiPsTileIcon } from "~/ui/henji-ai-ps-icon";
import { cn } from "~/ui/lib/utils";
import { SayItIcon } from "~/ui/sayit-icon";

/**
 * 原版官方产品图标：直接渲染各产品自有矢量应用徽标（不做二次渐变、发光或额外包框），
 * 未来新增尚未定制图标的产品时平滑回退到深色首字徽标。
 */
export function ProductAppIcon({
  id,
  name,
  size = 48,
  className,
}: {
  id?: string;
  name: string;
  size?: number;
  className?: string;
}) {
  if (id === "say-it") {
    return <SayItIcon size={size} className={cn("flex-none", className)} />;
  }
  if (id === "henji-ai-ps") {
    return <HenjiAiPsTileIcon size={size} className={cn("flex-none", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn(
        "grid flex-none place-items-center rounded-[10px] border border-mist-line bg-[#111827] text-[14px] font-bold text-on-scene",
        className,
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}
