import socialSpriteUrl from "../../icons/social.svg?no-inline";
import { cn } from "~/ui/lib/utils";

// 外置单色平台图标精灵（Simple Icons 路径），通过同源 SVG sprite 复用，既支持 currentColor 又不占用首页 JS 预算。
const VALID_IDS = new Set(["bilibili", "youtube", "xiaohongshu", "douyin", "github", "windows", "apple", "qq"]);

// 抖音音符纵向较满、略瘦，微缩以对齐相邻徽标的视觉体量；小红书为横向圆角徽标，略宽一点保持可读；
// github / windows / apple 已在 icons/social.svg 的 24px 网格内按几何面积做过等重补偿，这里保持同一字号盒即可平齐。
const OPTICAL_CLASS: Record<string, string> = {
  xiaohongshu: "w-[1.28em] h-[1.06em]",
  douyin: "size-[1.06em] scale-[0.9]",
};

export function SocialIcon({ id, className }: { id: string; className?: string }) {
  if (!VALID_IDS.has(id)) return null;
  return (
    <svg aria-hidden className={cn("size-[1.08em] flex-none", OPTICAL_CLASS[id], className)}>
      <use href={`${socialSpriteUrl}#${id}`} />
    </svg>
  );
}
