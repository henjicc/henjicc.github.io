import type * as React from "react";
import { cn } from "~/ui/lib/utils";

function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex items-center font-num text-micro font-bold tracking-[0.04em] text-ink-faint tabular-nums",
        className,
      )}
      {...props}
    />
  );
}

export { Kbd };
