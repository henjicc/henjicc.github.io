import wordmarkUrl from "../../icons/wordmark.svg?no-inline";
import { cn } from "~/ui/lib/utils";

// 首页“痕继痕迹”主标题矢量字标（演示创黑 FLY 轮廓外置为静态 SVG，不占用首页 JS 预算）。
export { wordmarkUrl };

export function Wordmark({ className }: { className?: string }) {
  return (
    <img
      src={wordmarkUrl}
      alt=""
      width={413}
      height={95}
      decoding="sync"
      fetchPriority="high"
      draggable={false}
      className={cn("block max-w-full select-none", className)}
    />
  );
}
