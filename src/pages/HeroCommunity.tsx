import { ArrowUpRight } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { CommunityGroup } from "~/content/site";
import { HERO_GROUP_DIRECT_LIMIT } from "~/content/site";
import { CommunityQrTile } from "~/ui/community-qr";
import { cn } from "~/ui/lib/utils";
import { SocialIcon } from "~/ui/social-icon";

const loadCommunityDialog = () => import("./CommunityDialog");
const CommunityDialog = lazy(loadCommunityDialog);

/**
 * 首页首屏右上角「QQ 交流群」模块（轻雾通透玻璃，与左下字标、右下自研产品形成四隅平衡构图）：
 * - 1~2 个群时，桌面宽屏（>=1200px）直接展示两张轻薄磨砂二维码卡片：手机可直接扫小码，点击卡片则直接跳转加群链接；
 * - 3 个及以上群时自动收拢为单枚轻雾「加入交流群」入口按钮，由弹层集中列表展示；
 * - 移动端与平板（<1200px）使用与顶部导航齐平的轻雾入口按钮，点开底部抽屉可直跳加群或复制群号。
 */
export function HeroCommunity({
  groups,
  className,
}: {
  groups: readonly CommunityGroup[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dialogReady, setDialogReady] = useState(false);

  if (!groups.length) return null;

  const directDesktop = groups.length <= HERO_GROUP_DIRECT_LIMIT;

  function preload() {
    void loadCommunityDialog();
  }

  function openDialog() {
    setDialogReady(true);
    setOpen(true);
  }

  return (
    <>
      <div className={cn("wrap relative z-1 flex justify-end", className)}>
        {/* 移动端 / 平板（以及未来 >2 个群时的桌面端）：与左侧无底块顶栏统一的轻入口按钮（常态无底色无边框，悬停轻浮现微雾） */}
        <button
          type="button"
          onMouseEnter={preload}
          onFocus={preload}
          onClick={openDialog}
          className={cn(
            "squircle focus-ring press -mr-2.5 inline-flex min-h-11 animate-mist-in cursor-pointer items-center gap-1.5 rounded-sm bg-transparent px-2.5 text-[clamp(14px,0.88vw,18px)] font-medium tracking-[0.02em] whitespace-nowrap text-on-scene/84 [animation-delay:90ms] hover:bg-[rgba(255,255,255,0.12)] hover:text-on-scene active:bg-[rgba(255,255,255,0.16)] md:min-h-9 md:px-3",
            directDesktop && "min-[75rem]:hidden",
          )}
        >
          <SocialIcon id="qq" className="size-[1em] opacity-90" />
          <span className="max-sm:hidden">加入交流群</span>
          <span className="sm:hidden">交流群</span>
          {groups.length > HERO_GROUP_DIRECT_LIMIT ? (
            <span className="squircle inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-xs bg-[rgba(255,255,255,0.18)] px-1 text-[11px] font-semibold text-on-scene">
              {groups.length}
            </span>
          ) : null}
        </button>

        {/* 桌面宽屏且 1~2 个群时：轻薄通透磨砂二维码直跳卡片，与底部自研产品统一 20px 连续曲率圆角并严格右对齐 */}
        {directDesktop ? (
          <aside aria-label="QQ 交流群" className="mt-1.5 hidden flex-col gap-2.5 min-[75rem]:flex">
            <div className="flex h-6 animate-mist-in items-center px-1 [animation-delay:100ms]">
              <span className="text-[clamp(12px,0.78vw,14px)] font-semibold tracking-[0.08em] text-on-scene/92">
                QQ 交流群
              </span>
            </div>

            <div className={cn("grid gap-3 xl:gap-3.5", groups.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
              {groups.map((group, idx) => (
                <a
                  key={group.id}
                  href={group.href}
                  target="_blank"
                  rel="noreferrer"
                  style={{ animationDelay: `${130 + idx * 65}ms` }}
                  aria-label={`加入 ${group.name}（群号 ${group.groupNumber}）`}
                  className="squircle focus-ring press group/qr relative flex animate-mist-in items-center gap-3.5 rounded-card border border-[rgba(255,255,255,0.26)] bg-[rgba(15,19,23,0.20)] p-2.5 pr-3.5 text-left shadow-[0_8px_26px_rgba(0,0,0,0.10),inset_0_1px_0_rgba(255,255,255,0.22)] [backdrop-filter:blur(18px)_saturate(1.25)] hover:-translate-y-0.5 hover:border-[rgba(255,255,255,0.46)] hover:bg-[rgba(15,19,23,0.34)] hover:shadow-[0_14px_36px_rgba(0,0,0,0.18),inset_0_1px_0_rgba(255,255,255,0.32)] xl:gap-3.5 xl:p-3 xl:pr-4"
                >
                  <CommunityQrTile group={group} size="sm" />

                  <div className="flex min-w-[7.75rem] flex-1 flex-col justify-between self-stretch py-[2px] xl:min-w-[8.5rem]">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[clamp(14px,0.88vw,16px)] leading-[1.2] font-bold tracking-[0.01em] text-on-scene">
                          {group.name}
                        </span>
                        <ArrowUpRight
                          aria-hidden
                          className="motion-surface size-3.5 flex-none text-on-scene/60 group-hover/qr:translate-x-0.5 group-hover/qr:-translate-y-0.5 group-hover/qr:text-on-scene"
                        />
                      </div>

                      <div className="mt-1.5 flex items-baseline gap-1.5 leading-none">
                        <span className="text-[11px] font-medium text-on-scene/64">群号</span>
                        <span className="font-num text-[clamp(12.5px,0.76vw,13.5px)] font-semibold tracking-[0.03em] text-on-scene/94 tabular-nums">
                          {group.groupNumber}
                        </span>
                      </div>
                    </div>

                    <span className="motion-surface inline-flex items-center gap-1.5 text-[11.5px] leading-none font-medium text-on-scene/76 group-hover/qr:text-on-scene">
                      <SocialIcon id="qq" className="size-3 opacity-88" />
                      <span>扫码或点击加群</span>
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </aside>
        ) : null}
      </div>

      {dialogReady ? (
        <Suspense fallback={null}>
          <CommunityDialog groups={groups} open={open} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
