import { lazy, Suspense, type ReactNode } from "react";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import "~/design/global.css";
import { AppShell } from "~/shell/AppShell";
import favicon from "../../icons/favicon.svg?url";
import type { Route } from "./+types/root";

export const links: Route.LinksFunction = () => [
  { rel: "icon", type: "image/svg+xml", href: favicon },
  { rel: "alternate", type: "text/plain", href: "/llms.txt", title: "LLMs.txt" },
  { rel: "alternate", type: "text/plain", href: "/llms-full.txt", title: "LLMs Full" },
];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <meta charSet="utf-8" />
        {/* interactive-widget：安卓 Chrome 弹出软键盘时缩小布局视口，手机上贴底的对话框跟着上移，底部的输入框不被键盘挡住。TOY 的 index.html 同样写了 */}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content" />
        <meta name="theme-color" content="#090909" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

// 按需加载：只有数据请求返回 404 时才用得到（找不到的地址平时由通配路由接住），不放进每个页面首屏的包，首页的 JS 有预算
const NotFoundPage = lazy(() => import("~/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })));

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status === 404)
    return (
      <Suspense fallback={null}>
        <NotFoundPage />
      </Suspense>
    );
  return (
    <main className="wrap grid min-h-dvh content-center gap-3">
      <h1 className="m-0 text-title-2">页面出错了</h1>
      <p className="m-0 text-body text-ink-muted">刷新一下试试，还不行就回首页。</p>
    </main>
  );
}
