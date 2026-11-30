import { ArrowRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from "react";
import { Link } from "react-router";
import { cn } from "~/ui/lib/utils";
import { Tag } from "~/ui/tag";
import { toolTransition } from "~/ui/vt";

type ToolCardProps = {
  id: string;
  name: string;
  summary: string;
  icon: LucideIcon;
  status?: "live" | "plan";
  /** 站内地址，走路由和共享元素过渡。 */
  to?: string;
  /** 站外地址。 */
  href?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** 上半区的情绪微场景橱窗；未传入时用柔和聚光灯展示图标，便于未来新工具零配置接入。 */
  stage?: ReactNode;
  /** 底部运行方式说明（如“浏览器本地”或“自备模型接口”）。 */
  meta?: string;
  className?: string;
  style?: CSSProperties;
};

export function iconBlock(plan: boolean, size: "md" | "sm" = "md") {
  return cn(
    "grid place-items-center",
    size === "md" ? "size-11 rounded-md [&_svg]:size-[22px]" : "size-7 rounded-sm [&_svg]:size-4",
    plan ? "bg-surface-raised text-ink-muted" : "bg-sky-soft text-sky-text",
  );
}

function trackSpotlight(e: PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
}

function DefaultStage({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <div className="relative z-1 grid size-16 place-items-center rounded-lg border border-line-strong bg-ground/80 text-ink-muted shadow-inner-light transition-[border-color,color,transform] duration-(--dur-base) ease-out group-hover:scale-105 group-hover:border-sky/60 group-hover:text-sky-text">
      <Icon aria-hidden className="size-7" />
    </div>
  );
}

function ToolCard({ id, name, summary, icon: Icon, status = "live", to, href, onClick, stage, meta, className, style }: ToolCardProps) {
  const plan = status === "plan";
  const Arrow = to ? ArrowRight : ArrowUpRight;

  const body = (
    <>
      <div className="relative flex aspect-16/10 items-center justify-center overflow-hidden border-b border-line bg-surface-sunken p-4">
        <div aria-hidden className="stage-dots pointer-events-none absolute inset-0 opacity-50" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(75%_65%_at_50%_20%,rgba(28,58,44,0.26),transparent_74%)] transition-opacity duration-(--dur-gentle) ease-out group-hover:opacity-100"
        />
        {stage ?? <DefaultStage icon={Icon} />}
      </div>

      <div className="relative z-1 flex flex-1 flex-col gap-2 px-5 pt-4.5 pb-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="m-0 text-title-3 text-ink">
            <span {...(plan ? {} : toolTransition(id, "name"))}>{name}</span>
          </h3>
          {plan ? (
            <Tag tone="amber">计划中</Tag>
          ) : (
            <Arrow
              aria-hidden
              className="size-[17px] -translate-x-0.5 text-ink-faint transition-[color,transform] duration-(--dur-base) ease-out group-hover:translate-x-0.5 group-hover:text-sky-text"
            />
          )}
        </div>
        <p className="m-0 text-ui leading-[1.65] font-normal text-ink-muted">{summary}</p>
        {meta ? (
          <div className="mt-auto flex items-center gap-2 pt-2 text-micro text-ink-faint">
            <span aria-hidden className={cn("size-1.5 rounded-full", plan ? "bg-amber/80" : "bg-sky/80")} />
            <span>{meta}</span>
          </div>
        ) : null}
      </div>
    </>
  );

  const shared = cn("group focus-ring mood-card flex flex-col text-ink", className);

  if (plan) {
    return (
      <div className={cn(shared, "opacity-80")} style={style}>
        {body}
      </div>
    );
  }
  if (to) {
    return (
      <Link to={to} viewTransition onClick={onClick} onPointerMove={trackSpotlight} className={shared} style={style}>
        {body}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer" onClick={onClick} onPointerMove={trackSpotlight} className={shared} style={style}>
      {body}
    </a>
  );
}

export { ToolCard };
