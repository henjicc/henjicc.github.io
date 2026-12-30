import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import type { CommunityGroup } from "~/content/site";
import { platform } from "~/platform";
import { CommunityQrTile } from "~/ui/community-qr";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "~/ui/dialog";
import { SocialIcon } from "~/ui/social-icon";

/**
 * 交流群集合弹层（仅在移动端/平板或未来超过 2 个群时按需懒加载，不占首屏 145KB JS 预算）：
 * - 集中列出全部 QQ 交流群，每项自带小巧可扫二维码与整卡点击直跳加群入口；
 * - 填入正式群号后自动显示一键复制按钮。
 */
export default function CommunityDialog({
  groups,
  open,
  onClose,
}: {
  groups: readonly CommunityGroup[];
  open: boolean;
  onClose: () => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  async function copyGroupNumber(group: CommunityGroup) {
    if (!group.groupNumber) return;
    const result = await platform.copyText(group.groupNumber);
    if (result === "copied") {
      setCopiedId(group.id);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(480px,calc(100%-32px))] gap-5 border border-line bg-surface p-6">
        <div className="pr-8">
          <DialogTitle className="flex items-center gap-2 text-[19px] font-bold tracking-[0.01em] text-ink">
            <SocialIcon id="qq" className="size-[18px] text-ink/90" />
            <span>加入 QQ 交流群</span>
          </DialogTitle>
          <DialogDescription className="mt-1 text-caption text-ink-muted">
            扫码或点击对应产品卡片直接跳转加群
          </DialogDescription>
        </div>

        <div className="grid gap-3">
          {groups.map((group) => (
            <div
              key={group.id}
              className="squircle motion-surface group/item relative flex items-center gap-4 rounded-lg border border-line bg-surface-raised/65 p-3 hover:-translate-y-0.5 hover:border-line-strong hover:bg-surface-raised"
            >
              <CommunityQrTile group={group} size="md" />

              <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <a
                      href={group.href}
                      target="_blank"
                      rel="noreferrer"
                      className="focus-ring block truncate text-[16px] leading-[1.25] font-bold text-ink after:absolute after:inset-0"
                    >
                      {group.name}
                    </a>
                    <ArrowUpRight
                      aria-hidden
                      className="motion-surface size-4 flex-none text-ink-faint group-hover/item:translate-x-0.5 group-hover/item:-translate-y-0.5 group-hover/item:text-ink"
                    />
                  </div>

                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyGroupNumber(group)}
                      aria-label={`复制 ${group.name} 群号 ${group.groupNumber}`}
                      className="squircle focus-ring press relative z-10 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-2.5 text-[12px] text-ink hover:bg-mist"
                    >
                      <span className="text-ink-muted">群号</span>
                      <span className="font-num font-semibold tracking-[0.03em] tabular-nums">{group.groupNumber}</span>
                      {copiedId === group.id ? (
                        <Check aria-hidden className="size-3 text-moss" />
                      ) : (
                        <Copy aria-hidden className="size-3 opacity-70" />
                      )}
                    </button>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 text-micro text-ink-muted">
                  <SocialIcon id="qq" className="size-3 opacity-78" />
                  <span>扫码或点击加群</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
