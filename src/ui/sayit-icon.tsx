import sayItUrl from "../../icons/sayit.svg";

// 官方应用图标以独立 SVG 资源加载（内含苹果连续曲率超椭圆外框与视觉重心补偿），不占用首页 JS 预算。
export function SayItIcon({ size = 48, className }: { size?: number; className?: string }) {
  return <img src={sayItUrl} alt="" width={size} height={size} aria-hidden decoding="async" className={className} />;
}
