import type { ReactNode } from "react";
import { cn } from "~/ui/lib/utils";

/** 控制栏里的一组设置：极简大写标签 + 控件，组间以 1px 细线轻分，不做卡片框。 */
export function ControlGroup({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-4 [&+&]:border-t [&+&]:border-line [&+&]:pt-6", className)}>
      {title ? <h3 className="m-0 text-micro font-bold tracking-[0.12em] text-ink-faint uppercase">{title}</h3> : null}
      {children}
    </section>
  );
}
