import { ArrowDown, ArrowUpRight, LayoutGrid } from "lucide-react";
import type { FeaturedProduct, ProductPlatform } from "~/content/site";
import { HERO_PRODUCT_LIMIT } from "~/content/site";
import { HenjiAiPsTileIcon } from "~/ui/henji-ai-ps-icon";
import { cn } from "~/ui/lib/utils";
import { SayItIcon } from "~/ui/sayit-icon";
import { SocialIcon } from "~/ui/social-icon";

const PLATFORM_LABEL: Record<ProductPlatform, string> = {
  windows: "Windows",
  macos: "macOS",
};

/**
 * 原版官方产品图标：直接渲染各产品自有矢量应用徽标（不做二次渐变、发光或额外包框），
 * 未来新增尚未定制图标的产品时平滑回退到深色首字徽标。
 */
function ProductAppIcon({ id, name, className }: { id: string; name: string; className?: string }) {
  if (id === "say-it") {
    return <SayItIcon size={48} className={cn("flex-none", className)} />;
  }
  if (id === "henji-ai-ps") {
    return <HenjiAiPsTileIcon size={48} className={cn("flex-none", className)} />;
  }
  return (
    <span
      aria-hidden
      className={cn(
        "grid flex-none place-items-center rounded-[10px] border border-mist-line bg-[#111827] text-[16px] font-bold text-on-scene",
        className,
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/**
 * 产品元信息单色图标行（开源免费 → GitHub 图标；支持平台 → Windows / Apple 图标）：
 * - 三枚图标均采用实心单色 `currentColor`，并在 `icons/social.svg` 的 24px 网格内按几何视觉重量完成面积均衡
 *   （实心方块 Windows 按 0.88 方圆等重比收至 17.6×17.6，圆形 GitHub 20×19.5，带顶叶的 Apple 放大 1.07× 并上移重心 1.35 单位）；
 * - 这里统一放入等高 `15px` 视觉槽位，左侧做 `-ml-[3px]` 光学边缘补偿使其与上方产品名首字左对齐，中间以 1px 发丝线区隔“开源仓库”与“运行平台”。
 */
function ProductMetaIcons({
  name,
  github,
  platforms,
}: {
  name: string;
  github?: string;
  platforms: readonly ProductPlatform[];
}) {
  if (!github && !platforms.length) return null;
  const platformTitle = `支持 ${platforms.map((p) => PLATFORM_LABEL[p]).join(" / ")}`;

  return (
    <div className="mt-1.5 flex items-center gap-2 text-on-scene/60">
      {github ? (
        <a
          href={github}
          target="_blank"
          rel="noreferrer"
          aria-label={`${name} 开源仓库（GitHub）`}
          title="开源免费 · GitHub"
          className="focus-ring relative z-10 -ml-[3px] inline-flex size-5 items-center justify-center rounded-xs text-on-scene/64 transition-colors duration-(--dur-quick) hover:text-on-scene"
        >
          <SocialIcon id="github" className="size-[15px]" />
        </a>
      ) : null}

      {github && platforms.length ? <span aria-hidden className="h-3 w-px rounded-full bg-line-strong" /> : null}

      {platforms.length ? (
        <span className="inline-flex items-center gap-1.5" aria-label={platformTitle} title={platformTitle}>
          {platforms.map((platform) => (
            <span key={platform} className="inline-flex size-4 items-center justify-center" title={PLATFORM_LABEL[platform]}>
              <SocialIcon id={platform === "macos" ? "apple" : "windows"} className="size-[15px]" />
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

/**
 * 首页首屏右侧「自研产品」极简大块展区（A1 方案）：
 * - 每块顶部「原版大图标 + 软件名称（下接开源与平台单色图标行）+ 右上极简 ↗」，下方留白展示 2 行简介；
 * - 首屏上限 5 款：2 款左右并排；4 款 2×2；3 款、5 款或超出 5 款时末格自动补同尺寸「查看更多」块，保持 2 列矩阵工整对称。
 */
export function HeroProducts({
  products,
  onViewAll,
  layout = "dock",
  className,
}: {
  products: readonly FeaturedProduct[];
  onViewAll: () => void;
  /** dock：桌面右侧 2 列极简大块展区；row：当首屏右侧被最新视频占据时退到底部横向平铺 */
  layout?: "dock" | "row";
  className?: string;
}) {
  if (!products.length) return null;
  const visible = products.slice(0, HERO_PRODUCT_LIMIT);
  const overflowCount = Math.max(0, products.length - visible.length);
  const showMoreCard = layout === "dock" && (visible.length === 3 || visible.length === 5 || overflowCount > 0);
  const dense = visible.length >= 4;

  const iconClass = dense
    ? "size-9 sm:size-10"
    : "size-11 xl:size-12 min-[120rem]:size-14";

  return (
    <aside aria-label="自研产品" className={cn("flex w-full min-w-0 flex-col gap-3", className)}>
      <div className="flex animate-mist-in items-center justify-between px-1 [animation-delay:170ms]">
        <span className="text-[clamp(12px,0.78vw,14px)] font-semibold tracking-[0.08em] text-on-scene/64 [text-shadow:0_1px_10px_rgba(0,0,0,0.5)]">
          自研产品
        </span>
        <button
          type="button"
          onClick={onViewAll}
          className="focus-ring group/all inline-flex cursor-pointer items-center gap-1 rounded-xs py-0.5 text-[clamp(12px,0.78vw,14px)] font-medium text-on-scene/70 [text-shadow:0_1px_10px_rgba(0,0,0,0.5)] transition-colors duration-(--dur-quick) hover:text-on-scene"
        >
          <span>{products.length > 2 ? `全部 ${products.length} 款` : "全部工具"}</span>
          <ArrowDown
            aria-hidden
            className="size-3.5 transition-transform duration-(--dur-quick) ease-out group-hover/all:translate-y-0.5"
          />
        </button>
      </div>

      <div
        className={cn(
          "grid grid-cols-1",
          dense ? "gap-3" : "gap-3.5 xl:gap-4",
          layout === "dock"
            ? visible.length > 1 && "sm:grid-cols-2"
            : visible.length === 2
              ? "sm:grid-cols-2"
              : visible.length >= 3 && "sm:grid-cols-2 lg:grid-cols-3",
        )}
      >
        {visible.map((product, idx) => (
          <article
            key={product.id}
            style={{ animationDelay: `${190 + idx * 70}ms` }}
            className={cn(
              "squircle-cta group/card relative flex animate-mist-in flex-col justify-between rounded-[20px] border border-[rgba(255,255,255,0.16)] bg-[rgba(14,16,17,0.48)] shadow-[0_18px_44px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.10)] [backdrop-filter:blur(22px)_saturate(1.35)] transition-[transform,background-color,border-color,box-shadow] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.34)] hover:bg-[rgba(22,25,27,0.62)] hover:shadow-[0_24px_56px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.16)]",
              dense ? "p-3.5 xl:p-4" : "p-4.5 sm:p-5 xl:p-5.5 min-[120rem]:p-6",
            )}
          >
            <div className="flex items-center gap-3 xl:gap-3.5">
              <ProductAppIcon
                id={product.id}
                name={product.name}
                className={cn(
                  iconClass,
                  "transition-transform duration-(--dur-base) ease-out group-hover/card:scale-[1.04]",
                )}
              />

              <div className="min-w-0 flex-1">
                <a
                  href={product.href}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    "focus-ring block truncate rounded-xs leading-[1.28] font-bold tracking-[0.01em] text-on-scene after:absolute after:inset-0",
                    dense ? "text-[clamp(15px,0.92vw,18px)]" : "text-[clamp(17px,1.06vw,22px)]",
                  )}
                >
                  {product.name}
                </a>
                <ProductMetaIcons name={product.name} github={product.github} platforms={product.platforms} />
              </div>

              <span
                aria-hidden
                className="inline-flex size-7 flex-none self-start items-center justify-center rounded-lg text-on-scene/50 transition-colors duration-(--dur-base) ease-out group-hover/card:text-on-scene"
              >
                <ArrowUpRight className="size-4 transition-transform duration-(--dur-base) ease-out group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5" />
              </span>
            </div>

            <p
              className={cn(
                "mb-0 line-clamp-2 leading-[1.56] text-on-scene/76",
                dense
                  ? "mt-2.5 text-[clamp(12px,0.75vw,13.5px)]"
                  : "mt-3.5 text-[clamp(13px,0.82vw,15.5px)] xl:mt-4",
              )}
            >
              {product.tagline}
            </p>
          </article>
        ))}

        {showMoreCard ? (
          <button
            type="button"
            onClick={onViewAll}
            style={{ animationDelay: `${190 + visible.length * 70}ms` }}
            className={cn(
              "squircle-cta focus-ring group/more flex animate-mist-in cursor-pointer flex-col justify-between rounded-[20px] border border-dashed border-[rgba(255,255,255,0.22)] bg-[rgba(14,16,17,0.30)] text-left [backdrop-filter:blur(18px)_saturate(1.25)] transition-[transform,background-color,border-color] duration-(--dur-base) ease-out hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.42)] hover:bg-mist-strong",
              dense ? "p-3.5 xl:p-4" : "p-4.5 sm:p-5 xl:p-5.5 min-[120rem]:p-6",
            )}
          >
            <div className="flex w-full items-center justify-between">
              <span
                aria-hidden
                className={cn(
                  "inline-flex items-center justify-center rounded-[11px] bg-mist-strong text-on-scene/80",
                  iconClass,
                )}
              >
                <LayoutGrid className="size-5" />
              </span>
              <span aria-hidden className="inline-flex size-7 items-center justify-center rounded-lg text-on-scene/62">
                <ArrowDown className="size-4 transition-transform duration-(--dur-base) ease-out group-hover/more:translate-y-0.5 group-hover/more:text-on-scene" />
              </span>
            </div>

            <div className={dense ? "mt-2.5" : "mt-3.5 xl:mt-4"}>
              <div
                className={cn(
                  "leading-[1.3] font-bold text-on-scene/92",
                  dense ? "text-[clamp(14.5px,0.88vw,17px)]" : "text-[clamp(16px,0.98vw,20px)]",
                )}
              >
                {overflowCount > 0 ? `查看更多（+${overflowCount} 款）` : "查看更多工具"}
              </div>
              <p
                className={cn(
                  "mt-1 mb-0 leading-[1.48] text-on-scene/58",
                  dense ? "text-[clamp(11.5px,0.72vw,13px)]" : "text-[clamp(12.5px,0.78vw,14px)]",
                )}
              >
                下滑浏览全部自研产品与小工具
              </p>
            </div>
          </button>
        ) : null}
      </div>
    </aside>
  );
}
