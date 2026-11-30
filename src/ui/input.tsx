import type * as React from "react";
import { cn } from "~/ui/lib/utils";

const fieldBox =
  "w-full min-w-0 rounded-sm border border-transparent bg-mist text-ui font-normal text-ink outline-none transition-[background-color,border-color] duration-(--dur-quick) ease-out placeholder:text-ink-faint hover:not-disabled:bg-mist-strong/80 focus:border-line-strong focus:bg-mist-strong disabled:cursor-not-allowed disabled:text-ink-faint aria-invalid:border-ember";

function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return <input type={type} data-slot="input" className={cn(fieldBox, "h-9.5 px-3 max-md:h-11", className)} {...props} />;
}

export { Input, fieldBox };
