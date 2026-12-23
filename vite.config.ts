import { fileURLToPath } from "node:url";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// 仅把首页首屏原本就会下载的 20+ 个 0.1–3 KB 碎模块合并为一个共享块，
// 减少首次冷启动请求瀑布流，同时严禁把 zod / videos.json / CommandPalette / 工具页代码卷进首屏。
function isHomeSharedModule(id: string): boolean {
  const p = id.replace(/\\/g, "/");
  return (
    /\/src\/shell\/(env|handle|links|media|meta|nav|palette)\.tsx?$/.test(p) ||
    /\/src\/content\/(site|videos)\.ts$/.test(p) ||
    /\/src\/platform\/(web|index|contract)\.ts$/.test(p) ||
    /\/src\/tools\/(registry|lookup|define|watermark\/meta|random-picker\/meta|batch-text\/meta)\.ts$/.test(p) ||
    /\/src\/ui\/(lib\/utils|tool-card|social-icon|wordmark|sayit-icon|mist-panel)\.tsx?$/.test(p) ||
    /\/src\/pages\/(scene|ToolGrid)\.tsx?$/.test(p) ||
    /\/node_modules\/(clsx|tailwind-merge|zustand)\//.test(p) ||
    /\/node_modules\/lucide-react\/dist\/esm\/(createLucideIcon|shared\/src\/utils|icons\/(arrow-right|arrow-up-right|chevron-down|play|search|stamp|shuffle|file-text))\.m?js$/.test(
      p,
    )
  );
}

// 网站构建（React Router 框架模式，预渲染成静态页面）。TOY 包用 vite.toy.config.ts，两边共用 src/ 下的页面和组件。
export default defineConfig({
  define: {
    __PLATFORM__: JSON.stringify("web"),
    __TOY_TARGET__: "null",
  },
  resolve: {
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: "react-core",
                  test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                  priority: 30,
                },
                {
                  name: "home-shared",
                  test: isHomeSharedModule,
                  priority: 20,
                },
              ],
            },
          },
        },
      },
    },
  },
  plugins: [tailwindcss(), reactRouter()],
});
