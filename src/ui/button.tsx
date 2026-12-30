import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type * as React from "react";
import { cn } from "~/ui/lib/utils";

// 纯黑白灰克制按钮体系：一个视图只有一枚纯白实心 primary，其余次级操作常态无重框/无底色，悬停才柔和浮现。
const buttonVariants = cva(
  "squircle press focus-ring inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap border border-transparent font-bold leading-none select-none disabled:cursor-not-allowed disabled:text-ink-faint [&_svg]:pointer-events-none",
  {
    variants: {
      variant: {
        primary:
          "border-0 bg-ink font-bold text-ground hover:not-disabled:bg-on-scene hover:not-disabled:shadow-[0_8px_24px_rgba(255,255,255,0.14)] disabled:bg-surface-raised disabled:text-ink-faint disabled:shadow-none",
        secondary: "bg-transparent text-ink-muted hover:not-disabled:bg-mist hover:not-disabled:text-ink",
        ghost: "bg-transparent text-ink-muted hover:not-disabled:bg-mist hover:not-disabled:text-ink",
        mist: "border-mist-line bg-mist text-on-scene shadow-inner-light backdrop-blur-(--blur-mist) hover:not-disabled:bg-mist-strong",
        danger: "bg-transparent text-ember hover:not-disabled:bg-ember-soft",
      },
      // 手机上可点区域不小于 44×44，sm 和 md 在窄屏都拉到 44 高
      size: {
        sm: "h-8 rounded-sm px-2.5 text-caption max-md:h-11 [&_svg]:size-4",
        md: "h-9 rounded-sm px-3.5 text-ui max-md:h-11 [&_svg]:size-[17px]",
        lg: "h-10.5 rounded-sm px-5 text-ui max-md:h-12 [&_svg]:size-[18px]",
      },
      done: { true: "text-moss" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

function Button({ className, variant, size, done, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size, done, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants, type ButtonProps };
