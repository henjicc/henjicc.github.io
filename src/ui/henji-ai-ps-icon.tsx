import henjiAiPsUrl from "../../icons/henji-ai-ps.svg?no-inline";
import henjiAiPsTileUrl from "../../icons/henji-ai-ps-tile.svg?no-inline";

// 品牌标识以独立 SVG 资源加载（?no-inline 避免被 Vite 内联进首页 JS 预算）。
export function HenjiAiPsIcon({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <img
      src={henjiAiPsUrl}
      alt=""
      width={Math.round((size * 760) / 880)}
      height={size}
      aria-hidden
      decoding="async"
      className={className}
    />
  );
}

// 官方原版应用圆角徽标（源自 henji-ai-ps 官方 brand-tile.svg，不做二次渐变或发光修饰）。
export function HenjiAiPsTileIcon({ size = 48, className }: { size?: number; className?: string }) {
  return <img src={henjiAiPsTileUrl} alt="" width={size} height={size} aria-hidden decoding="async" className={className} />;
}
