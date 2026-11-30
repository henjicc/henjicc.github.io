import { Switch as SwitchPrimitive } from "radix-ui";
import { useId } from "react";
import { cn } from "~/ui/lib/utils";

type SwitchProps = {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

// 纯黑白灰圆润开关：开启为高反差纯白轨道配深黑圆形滑块。
function Switch({ label, checked, onCheckedChange, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <div className={cn("flex min-h-8 items-center justify-between gap-3 max-md:min-h-11", className)}>
      <label htmlFor={id} className="cursor-pointer text-ui font-bold text-ink/90">
        {label}
      </label>
      <SwitchPrimitive.Root
        id={id}
        data-slot="switch"
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="focus-ring group relative h-[22px] w-10 flex-none cursor-pointer rounded-full border border-transparent bg-mist-strong p-0 transition-[background-color,border-color] duration-(--dur-base) ease-out before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] data-[state=checked]:bg-ink disabled:cursor-not-allowed"
      >
        <SwitchPrimitive.Thumb className="absolute top-[2px] left-[2px] block size-4 rounded-full bg-ink-muted shadow-[0_1px_2px_rgb(0_0_0/0.25)] transition-[translate,background-color] duration-(--dur-base) ease-out data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-ground" />
      </SwitchPrimitive.Root>
    </div>
  );
}

export { Switch };
