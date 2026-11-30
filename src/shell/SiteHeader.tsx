import { ChevronDown, Menu } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink } from "react-router";
import { site } from "~/content/site";
import type { ToolEntry } from "~/tools/types";
import { IconButton } from "~/ui/icon-button";
import { cn } from "~/ui/lib/utils";
import { Logo } from "~/ui/logo";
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

const MobileMenuDialog = lazy(() => import("./MobileMenu"));
const ToolSwitcher = lazy(() => import("./ToolSwitcher"));

function MobileMenu({ scene }: { scene: boolean }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <IconButton
        icon={Menu}
        label={open ? "关闭菜单" : "菜单"}
        aria-expanded={open}
        className={cn("menu-x md:hidden", scene && "text-on-scene hover:not-disabled:bg-mist")}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
      />
      {loaded ? (
        <Suspense fallback={null}>
          <MobileMenuDialog open={open} onOpenChange={setOpen} />
        </Suspense>
      ) : null}
    </>
  );
}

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
    // 工具全屏时整页（html）进入全屏，轻提示和弹窗才能显示出来；顶栏在全屏里收起
    <header className={cn("sticky top-0 z-30 [:root:fullscreen_&]:hidden", className)}>
      <div
        className={cn(
          "flex h-17 items-center gap-4 border-b pr-[max(var(--space-4),env(safe-area-inset-right))] pl-[max(var(--space-4),env(safe-area-inset-left))] transition-[background-color,border-color,color] duration-(--dur-base) ease-out min-[120rem]:h-20",
          tool ? "md:px-6" : "md:px-[clamp(44px,6.5vw,240px)]",
          modeClass[mode],
        )}
      >
        <Link
          to="/"
          prefetch="intent"
          className="focus-ring flex min-h-11 items-center gap-2.5 rounded-sm text-[clamp(15px,0.9vw,20px)] font-bold tracking-[0.03em] whitespace-nowrap"
        >
          <Logo size={22} />
          <span>{site.name}</span>
        </Link>

        {tool ? (
          <div className="hidden min-w-0 items-center gap-1.5 text-ui text-ink-muted md:flex">
            <span aria-hidden className="text-line-strong">
              /
            </span>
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

        <div className="ml-auto flex items-center gap-2">
          {tool ? <div id="tool-header-actions" className="hidden items-center gap-2 md:flex" /> : null}
          {!tool && nav.length ? (
            <nav
              aria-label="主导航"
              className={cn(
                "hidden items-center gap-1 rounded-md px-1.5 py-1 transition-[background-color,border-color] duration-(--dur-base) ease-out md:flex",
                scene && "border border-[rgba(255,255,255,0.14)] bg-[rgba(12,12,12,0.38)] backdrop-blur-md",
              )}
            >
              {nav.map((p) => (
                <NavLink
                  key={p.path}
                  to={p.path}
                  prefetch="render"
                  className={({ isActive }) =>
                    cn(
                      "focus-ring relative inline-flex h-8 items-center rounded-sm px-3 text-[clamp(14px,0.82vw,17px)] opacity-80 transition-[opacity,background-color,color] duration-(--dur-quick) ease-out hover:bg-mist hover:opacity-100 min-[120rem]:h-9 min-[120rem]:px-4",
                      isActive && "opacity-100 text-on-scene",
                      isActive && !scene && "text-ink",
                    )
                  }
                >
                  {p.label}
                </NavLink>
              ))}
            </nav>
          ) : null}
          {nav.length ? <MobileMenu scene={scene} /> : null}
        </div>
      </div>
    </header>
  );
}
