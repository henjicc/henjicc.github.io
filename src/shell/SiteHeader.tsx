import { ChevronDown } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import type { ToolEntry } from "~/tools/types";
import { cn } from "~/ui/lib/utils";
import { isToy, toolsHome } from "./env";
import { useHydrated } from "./media";
import { sitePages } from "./nav";

export type HeaderMode = "scene" | "bar" | "solid";

const modeClass: Record<HeaderMode, string> = {
  scene: "border-transparent bg-transparent text-on-scene",
  bar: "border-line bg-[rgba(9,9,9,0.82)] text-ink backdrop-blur-(--blur-bar)",
  solid: "border-line bg-[rgba(9,9,9,0.9)] text-ink backdrop-blur-(--blur-bar)",
};

/** 首页首屏：透明悬浮压在照片上，滚过首屏后平滑浮现纯黑半透顶栏。 */
export function useSceneHeaderMode(scene: boolean): HeaderMode {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!scene) return;
    const onScroll = () => setScrolled(window.scrollY > Math.max(80, window.innerHeight * 0.55));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [scene]);
  return scene ? (scrolled ? "bar" : "scene") : "solid";
}

const ToolSwitcher = lazy(() => import("./ToolSwitcher"));

export function SiteHeader({ mode, tool, className }: { mode: HeaderMode; tool?: ToolEntry | null; className?: string }) {
  const scene = mode === "scene";
  const hydrated = useHydrated();
  const nav = isToy ? [] : sitePages.filter((p) => p.inNav);
  const switcherFallback = (
    <span className="inline-flex h-8 items-center gap-1 rounded-sm px-2.5 text-caption font-bold text-ink-muted">
      <span>切换工具</span>
      <ChevronDown aria-hidden className="size-3.5" />
    </span>
  );
  return (
    // 工具全屏时整页（html）进入全屏，轻提示和弹窗才能显示出来；顶栏在全屏里收起。
    // 首屏透明悬浮（scene）时仅导航本体接管指针事件，避免遮挡右上角与导航平齐的首屏交互区。
    <header className={cn("sticky top-0 z-30 [:root:fullscreen_&]:hidden", scene && "pointer-events-none", className)}>
      <div
        className={cn(
          "flex h-17 items-center gap-4 border-b pr-[max(var(--space-4),env(safe-area-inset-right))] pl-[max(var(--space-4),env(safe-area-inset-left))] transition-[background-color,border-color,color] duration-(--dur-base) ease-out min-[120rem]:h-20",
          tool ? "md:px-6" : "md:px-[clamp(44px,6.5vw,240px)]",
          modeClass[mode],
        )}
      >
        {!tool && nav.length ? (
          <nav aria-label="主导航" className="pointer-events-auto -ml-2.5 flex items-center gap-1.5 sm:gap-2.5">
            {nav.map((p) => (
              <NavLink
                key={p.path}
                to={p.path}
                end={p.path === "/"}
                prefetch="render"
                className={({ isActive }) =>
                  cn(
                    "squircle focus-ring motion-surface relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm px-2.5 text-[clamp(14px,0.88vw,18px)] font-medium tracking-[0.02em] whitespace-nowrap md:min-h-9 md:min-w-0 md:px-3",
                    isActive
                      ? cn(
                          "font-semibold after:absolute after:bottom-2 after:left-1/2 after:h-[1.5px] after:w-4 after:-translate-x-1/2 after:rounded-full after:bg-current md:after:bottom-1",
                          scene ? "text-on-scene" : "text-ink",
                        )
                      : scene
                        ? "text-on-scene/70 hover:bg-[rgba(255,255,255,0.10)] hover:text-on-scene"
                        : "text-ink-muted hover:bg-mist hover:text-ink",
                  )
                }
              >
                {p.label}
              </NavLink>
            ))}
          </nav>
        ) : null}

        {tool ? (
          <div className="flex min-w-0 items-center gap-1.5 text-ui text-ink-muted">
            {!isToy ? (
              <>
                <Link
                  to="/"
                  prefetch="intent"
                  className="focus-ring inline-flex h-8 items-center rounded-sm px-2 text-caption font-bold text-ink-muted transition-[background-color,color] duration-(--dur-quick) ease-out hover:bg-mist hover:text-ink"
                >
                  首页
                </Link>
                <span aria-hidden className="text-line-strong">
                  /
                </span>
              </>
            ) : null}
            {toolsHome ? (
              <>
                <Link
                  to={toolsHome}
                  prefetch="render"
                  className="focus-ring inline-flex h-8 items-center rounded-sm px-2 text-caption font-bold text-ink-muted transition-[background-color,color] duration-(--dur-quick) ease-out hover:bg-mist hover:text-ink"
                >
                  小工具
                </Link>
                <span aria-hidden className="text-line-strong">
                  /
                </span>
              </>
            ) : null}
            <b className="inline-flex items-center gap-2 px-1.5 font-bold whitespace-nowrap text-ink">
              <tool.icon aria-hidden className="size-4 text-ink-muted" />
              <span>{tool.name}</span>
            </b>
            {toolsHome ? (
              hydrated ? (
                <Suspense fallback={switcherFallback}>
                  <ToolSwitcher currentId={tool.id} />
                </Suspense>
              ) : (
                switcherFallback
              )
            ) : null}
          </div>
        ) : null}

        {tool ? (
          <div className="ml-auto flex items-center gap-2">
            <div id="tool-header-actions" className="hidden items-center gap-2 md:flex" />
          </div>
        ) : null}
      </div>
    </header>
  );
}
