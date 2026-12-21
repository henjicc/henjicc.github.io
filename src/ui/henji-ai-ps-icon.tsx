import henjiAiPsUrl from "../../icons/henji-ai-ps.svg?no-inline";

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
