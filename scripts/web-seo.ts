// 网站构建收尾：根据实际预渲染产出的 HTML 路由自动生成 build/client/sitemap.xml，
// 与 routes.ts / react-router.config.ts 保持单一事实源（showVideos 开关或新增工具时自动同步，404 页不入库）。
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";

const ORIGIN = "https://henjicc.com";
const OUT = "build/client";
// 独立仓库构建、通过 Caddy 挂载到同域 /t/ 下的产品官网（一并纳入主站 sitemap 供搜索引擎抓取）
const MOUNTED_PRODUCT_ROUTES = ["/t/sayit/", "/t/henji-ai-ps/"];
const REQUIRED_SEO_FILES = ["robots.txt", "llms.txt", "llms-full.txt", "49a25c37d2cea74f931c5f14f3c7f8ee.txt"];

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

const routes = Array.from(new Set([...collectRoutes(OUT), ...MOUNTED_PRODUCT_ROUTES])).sort((a, b) => {
  if (a === "/") return -1;
  if (b === "/") return 1;
  return a.localeCompare(b, "en");
});

const priorityFor = (route: string) => {
  if (route === "/") return "1.0";
  if (MOUNTED_PRODUCT_ROUTES.includes(route)) return "0.9";
  if (route === "/tools/" || route === "/about/") return "0.8";
  return "0.7";
};

const changefreqFor = (route: string) => {
  if (route === "/" || MOUNTED_PRODUCT_ROUTES.includes(route) || route === "/tools/") return "weekly";
  return "monthly";
};

const lastmod = new Date().toISOString().slice(0, 10);

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...routes.map(
    (route) =>
      `  <url>\n    <loc>${ORIGIN}${route}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${changefreqFor(route)}</changefreq>\n    <priority>${priorityFor(route)}</priority>\n  </url>`,
  ),
  "</urlset>",
  "",
].join("\n");

writeFileSync(join(OUT, "sitemap.xml"), xml, "utf8");

for (const file of REQUIRED_SEO_FILES) {
  if (!existsSync(join(OUT, file))) {
    throw new Error(`构建产物缺少关键 SEO/GEO 文件：${OUT}/${file}`);
  }
}

console.log(`已生成 ${OUT}/sitemap.xml（${routes.length} 条路由，lastmod=${lastmod}）`);
