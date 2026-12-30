import qrQqHenjiAiPsUrl from "../../icons/qr-qq-henji-ai-ps.svg?no-inline";
import qrQqSayitUrl from "../../icons/qr-qq-sayit.svg?no-inline";
import type { CommunityGroup } from "~/content/site";
import { cn } from "~/ui/lib/utils";
import { ProductAppIcon } from "~/ui/product-app-icon";

const DEFAULT_QR_BY_ID: Record<string, string> = {
  "say-it-qq": qrQqSayitUrl,
  "henji-ai-ps-qq": qrQqHenjiAiPsUrl,
};

/**
 * 轻雾通透风格二维码托盘：
 * - 悬停保持尺寸稳定不跳动，只做柔和透亮过渡（bg 0.88 → 0.97），兼顾扫码高对比度与雾景轻盈感；
 * - 未配置自定义群二维码时使用外置同风格矢量二维码（?no-inline，零首屏 JS 开销），并在中心留白槽叠加原版产品徽标。
 */
export function CommunityQrTile({
  group,
  size = "sm",
  className,
}: {
  group: CommunityGroup;
  size?: "sm" | "md";
  className?: string;
}) {
  const customQr = Boolean(group.qrSrc);
  const src = group.qrSrc ?? DEFAULT_QR_BY_ID[group.id] ?? qrQqSayitUrl;
  const md = size === "md";

  return (
    <div
      className={cn(
        "squircle motion-surface relative flex-none overflow-hidden rounded-md select-none",
        md
          ? "size-[96px] bg-[rgba(244,245,247,0.94)] p-[7px] shadow-[0_6px_18px_rgba(0,0,0,0.22)] ring-1 ring-[rgba(255,255,255,0.24)] group-hover/item:bg-[#ffffff]"
          : "size-[76px] bg-[rgba(248,249,250,0.90)] p-[6px] shadow-[0_3px_12px_rgba(0,0,0,0.12)] ring-1 ring-[rgba(255,255,255,0.45)] group-hover/qr:bg-[rgba(255,255,255,0.98)] xl:size-[80px] min-[120rem]:size-[86px]",
        className,
      )}
    >
      <img
        src={src}
        alt={`${group.name} QQ 二维码`}
        width={md ? 82 : 74}
        height={md ? 82 : 74}
        decoding="async"
        draggable={false}
        className="block size-full object-contain"
      />
      {!customQr ? (
        <span
          aria-hidden
          className={cn(
            "squircle pointer-events-none absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-xs bg-[#f4f5f7]",
            md
              ? "size-[20px] p-[1.5px]"
              : "size-[15px] p-[1px] xl:size-[16px] min-[120rem]:size-[17px]",
          )}
        >
          <ProductAppIcon
            id={group.productId}
            name={group.name}
            size={md ? 20 : 20}
            className="size-full rounded-xs"
          />
        </span>
      ) : null}
    </div>
  );
}
