// 网站构建收尾：根据实际预渲染产出的 HTML 路由自动生成 build/client/sitemap.xml，
// 与 routes.ts / react-router.config.ts 保持单一事实源（showVideos 开关或新增工具时自动同步，404 页不入库）。
import { readdirSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";

const ORIGIN = "https://www.henjihenji.com";
const OUT = "build/client";

function collectRoutes(dir: string, prefix = ""): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "assets") continue;
      routes.push(...collectRoutes(join(dir, entry.name), posix.join(prefix, entry.name)));
    } else if (entry.isFile() && entry.name === "index.html") {
      routes.push(prefix ? `/${prefix}/` : "/");
    }
  }
  return routes;
}

const routes = collectRoutes(OUT).sort((a, b) => {
  if (a === "/") return -1;
  if (b === "/") return 1;
  return a.localeCompare(b, "en");
});

const priorityFor = (route: string) => {
  if (route === "/") return "1.0";
  if (route === "/tools/" || route === "/about/") return "0.8";
  return "0.7";
};

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...routes.map(
    (route) => `  <url>\n    <loc>${ORIGIN}${route}</loc>\n    <priority>${priorityFor(route)}</priority>\n  </url>`,
  ),
  "</urlset>",
  "",
].join("\n");

writeFileSync(join(OUT, "sitemap.xml"), xml, "utf8");
console.log(`已生成 ${OUT}/sitemap.xml（${routes.length} 条路由）`);
