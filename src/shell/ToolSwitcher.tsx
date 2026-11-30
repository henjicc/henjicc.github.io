import { ChevronDown, Search } from "lucide-react";
import { Popover } from "radix-ui";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { liveTools, toolPath } from "~/tools/lookup";
import type { ToolEntry } from "~/tools/types";
import { cn } from "~/ui/lib/utils";
import { isToy } from "./env";

function matchTool(tool: ToolEntry, raw: string) {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  const hay = [tool.name, tool.id, ...tool.keywords].join(" ").toLowerCase();
  return hay.includes(q);
}

/** 锚定在顶栏“切换工具”原位的小型工具搜索下拉，只搜小工具、不弹整屏居中大窗。 */
export default function ToolSwitcher({ currentId }: { currentId: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();

  const items = useMemo(() => liveTools.filter((t) => matchTool(t, query)), [query]);
  const safeIndex = items.length ? Math.min(activeIndex, items.length - 1) : -1;

  function select(tool: ToolEntry) {
    setOpen(false);
    setQuery("");
    if (tool.id === currentId) return;
    void navigate(isToy ? `/tools/${tool.id}` : toolPath(tool.id));
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setQuery("");
          const curIdx = liveTools.findIndex((t) => t.id === currentId);
          setActiveIndex(curIdx >= 0 ? curIdx : 0);
        }
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          className="focus-ring press group inline-flex h-8 cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent px-2.5 text-caption font-bold text-ink-muted hover:bg-mist hover:text-ink data-[state=open]:bg-mist data-[state=open]:text-ink"
        >
          <span>切换工具</span>
          <ChevronDown aria-hidden className="size-3.5 transition-[rotate] duration-(--dur-base) ease-out group-data-[state=open]:rotate-180" />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          aria-label="切换工具"
          className="z-50 w-[248px] origin-top-left overflow-hidden rounded-md border border-line-strong bg-surface text-ink shadow-float outline-none data-[state=closed]:animate-[fade-out_var(--dur-quick)_var(--ease-in)_both] data-[state=open]:animate-[pop-in_var(--dur-base)_var(--ease-out)_both]"
        >
          <div className="flex h-10 items-center gap-2 border-b border-line px-3">
            <Search aria-hidden className="size-3.5 text-ink-faint" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(e) => {
                if (!items.length) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) => (i + 1) % items.length);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => (i - 1 + items.length) % items.length);
                } else if (e.key === "Enter" && safeIndex >= 0) {
                  e.preventDefault();
                  select(items[safeIndex]!);
                }
              }}
              placeholder="搜索工具"
              aria-label="搜索工具"
              className="h-full min-w-0 flex-1 border-0 bg-transparent text-caption text-ink outline-none placeholder:text-ink-faint"
            />
          </div>

          <div role="listbox" aria-label="小工具列表" className="grid max-h-64 gap-0.5 overflow-auto p-1.5">
            {items.length ? (
              items.map((t, i) => {
                const selected = i === safeIndex;
                const current = t.id === currentId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={current}
                    onMouseEnter={() => setActiveIndex(i)}
                    onClick={() => select(t)}
                    className={cn(
                      "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-sm border-0 bg-transparent px-2.5 text-left text-caption font-bold text-ink-muted transition-colors duration-(--dur-quick) ease-out",
                      selected && "bg-mist-strong text-ink",
                    )}
                  >
                    <t.icon aria-hidden className={cn("size-4 transition-colors duration-(--dur-quick)", selected || current ? "text-ink" : "text-ink-faint")} />
                    <span className="min-w-0 flex-1 truncate">{t.name}</span>
                    {current ? <i aria-hidden className="size-1.5 flex-none rounded-full bg-ink" /> : null}
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-5 text-center text-caption text-ink-faint">没有匹配的工具</div>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
