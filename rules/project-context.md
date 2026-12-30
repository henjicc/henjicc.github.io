---
template_state: ready
template_version: 27
---

# 项目上下文

> `template_state` 仅取 `pending` 或 `ready`，由初始化流程维护，不在其他文件复制状态。
> `template_version` 是本项目所依据的模板版本（Startwell），业务项目中保持不变，用于日后与模板比对。

## 目标与边界

- 产品：B 站 AI 科技区 UP 主「痕继痕迹」的个人主页 henjihenji.com。它是作品集和工具站的混合体：介绍本人，放视频和其他作品（以后会有摄影等），也是作者自己写的纯前端小工具的家。
- 产品形态：纯静态，没有后端。所有处理都在访客浏览器里完成，不上传用户文件。
- 现状：重构版 2026-11-24 上线，代码全在 `src/`（页面，以及工具 watermark、random-picker、batch-text）。2024 版旧站点的文件已从仓库删除。**做法以 [`docs/development-plan.md`](../docs/development-plan.md) 为准**（2026-11-24 用户确认）。要点：
  - 同一份代码发布到两个目标：网站（henjihenji.com，Cloudflare Pages，全部内容）和 B 站 TOY（只放工具：工具箱合集和单个工具）。两者的差异只放在平台适配层里。
  - 一个仓库、一个域名：主页 `/`，作品 `/works/`（暂时隐藏：`src/content/site.ts` 的 `showVideos` 为 `false` 时不注册、不构建，访问是 404），工具 `/tools/<id>/`，关于 `/about/`。水印工具和批量 LLM 文本处理器的源码已迁进本仓库。
  - 2026-11-24 用户决定：“转个格式”这一轮不迁（`gszh` 保持原样，新站暂时没有入口）；批量文本处理（id `batch-text`）第一版只上网站、不上 TOY，接口密钥默认只放内存，用户自己选记住时才存到设备上；迁入的旧工具不再保留英文界面；水印工具导出时保留原图的 EXIF，包括 GPS（和旧工具一致）。
  - 视频：2026-11-24 用户决定暂时不在网站上显示视频（「暂时不想在网站上显示我的视频」），由站点配置里的视频开关控制；频道数据照常显示。视频数据只在 Cloudflare Pages 构建时拉取，失败用仓库里提交的快照 `src/content/videos.json`。
  - 按“雾林设计系统”重新设计全部页面和工具，视觉完全统一（见下方“设计系统”）。
- 明确不做：常用软件 / 装机清单（2026-11-24 用户决定整体去掉）。
- 已完成（2026-11-24）：`wmt.henjihenji.com` 由 henjihenji.com 区域里的单一重定向规则 301 到 `https://www.henjihenji.com/tools/watermark/`（任何路径都跳到这一页）。规则要求该主机名有一条开代理的 DNS 记录，现在是占位用的 `A wmt → 192.0.2.1`（已代理），删掉它跳转就失效。旧的独立 Pages 项目 `watermark-tool` 和 `batch-llm-text-processor` 已删除。
- 不在本仓库的作品：“转个格式”是已发布的 B 站 TOY（路径 `gszh`，链接访问），纯前端的文件格式转换工具，源码在作者本机的另一个项目里。

## 设计系统

- 2026-11-30 个人主页按「静林画册 × 纯黑白灰情绪网格」升级落地：
  - **固定纯中性黑白灰暗色调**：去掉明暗主题切换与浅色主题，全站底色、表面、边框、文字与基础控件（按钮、开关、滑块、分段切换、输入框）统一采用无绿偏的中性黑白灰（`#090909` / `#0e0e0e` / `#121212` / `#f4f4f5`），主按钮采用高反差纯白实体、次级按钮常态无底色无重框（悬停柔和浮现），仅在键盘焦点与少量进行态细节使用点缀色。
  - **去卡片化统一工具工作台**：三款小工具统一采用通栏平面架构（左参数面 + `1px` 细分隔线 + 右暗房主舞台，支持顶栏右上角操作区 / 舞台居中操作区与顶部分类轻分页），拒绝卡片套卡片；「加个水印」支持画布直拖（自动匹配九宫格/平铺无缝平移）、滚轮缩放/`Shift`+滚轮旋转与 WebGPU 直出交换链加速；「随机抽取」支持多格式表格/文本/JSON 名单解析导入、导入旁原地「生成号码」浮层、无横线特粗单行大字、右侧舞台居中主按钮+真全屏按钮、隐藏左下人数与隐私提示，以及 WebGPU 加速流光 + 3D 金属礼花动效（静止休眠 0% GPU，无感回退 Canvas 2D）；「批量文本处理」默认进入纯本地规则流水线模式（内置 6 类规则积木与 5 套预设、支持正则标志与实时红删绿增 Diff / 左右对照 / 底部文件胶卷条与全局 `Ctrl+V` 粘贴），同时完整保留「AI 处理」与「导出」分页，支持先本地清洗再一键送入 AI 队列；工具列表页与首页工具网格去掉「浏览器本地 / 自备模型接口」小字，支持 3/4+ 工具动态列排版，卡片微场景与真实工具 UI 一一契合且全站采用零瞬移丝滑过渡。
  - **16:9 宽屏与 4K 100% 缩放适配**：`.wrap` 采用流式左右留白（`clamp(44px, 6.5vw, 240px)`，不再锁死 1140px 居中），标题与正文随视口流式放大，确保宽屏下文字靠左舒展、字号清晰。
  - **去产品化外壳与瞬时导航**：顶栏去掉左上角 Logo 与站点名，改为左侧直出无底块沉浸式导航（`首页 / 小工具 / 关于`，桌面与移动端一致直接展示），工具页左侧保留「首页 / 小工具 / 当前工具」面包屑与「切换工具」弹层；去掉顶栏搜索框（保留 `Ctrl/⌘ + K` 快捷命令面板）与主题切换按钮；页脚保留左侧 Logo + 站点名、平台链接与右下角版权信息（字体声明保留在关于页「开源许可」），去掉“想要别的小工具”引导条；栏目链接预取（`prefetch="render"`）、工具卡悬停预取（`prefetch="intent"`），并去掉会冻结 4K 画面的全屏 View Transition。
  - **两幕全屏首页与动效**：第一幕为 100% 视口封面（188B 内联极轻占位底图 LQIP + `BG01.webp` 路由 preload / `<picture>` 直出同步呈现，无 JS 透明门禁与 950ms 模糊延迟、「演示创黑 FLY」矢量字标 `icons/wordmark.svg`、带单色平台图标精灵 `icons/social.svg` 的等权外链按钮、桌面端右侧「自研产品」极简毛玻璃大块展区〔由 `src/content/site.ts` 的 `featuredProducts` 驱动，首屏上限 5 款，奇数或超出时末格自动补「查看更多」块，单块呈现原版官方图标 + 软件名称 + 经 24px 光学网格等重补偿的 GitHub/Windows/Apple 单色图标行 + 2 行简介〕与正中淡淡向下引导箭头）；第二幕为相对全屏的情绪网格小工具展区（首位展示桌面端开源语音工具「说吧!」官方连续曲率 SVG 图标微场景，次位展示 Photoshop AI 插件「痕迹 AI（PS 版）」工作区微场景，随后排列 3 款浏览器小工具，桌面 3 列舒展排版，滚动进入视口时交错浮现，带鼠标跟随微光）。
- 代码里的 `src/design/tokens.css` 是令牌的唯一数值来源。
- **全站按钮底色与连续曲率圆角规范（2026-12-30 统一）**：
  - **底色分级**：① 顶栏导航与顶栏轻触发器（如 `首页 / 小工具 / 关于`、移动端/折叠态右上角 `交流群`、次级辅助操作）常态一律**无底色、无边框**，仅在悬停/按压时柔和浮现微雾底；② 内容区独立动作按钮（首屏 4 枚社交按钮、主按钮、复制胶囊等）带清晰容器边界；③ 信息卡片（首屏 `QQ 交流群` 轻雾卡、`自研产品` 深磨砂卡、情绪工具卡）使用对应层级的磨砂/暗房面板。
  - **连续曲率圆角阶梯**：全站矩形按钮、卡片、托盘与弹窗统一启用 `squircle`（`corner-shape: var(--corner-squircle)` = `superellipse(1.65)`，纯圆/胶囊控件不加）；圆角严格走令牌并遵循内外同心原则：`xs 4px`（极小角标/中心图标框）→ `sm 8px`（顶栏项、常规按钮、复制按钮、输入框）→ `md 12px`（独立大按钮、二维码托盘）→ `lg 16px`（弹窗内嵌卡片）→ `card 20px`（一级卡片与桌面弹窗容器）→ `xl 26px`（移动端底部抽屉顶角），不再散落手写 `11px / 13px / 18px` 等非标圆角。
- 用户已否决、不要再出现的样式：
  - 切角（45° 斜切的角）和直角。所有元素统一用圆角，开关是圆润的轨道配圆形滑块（2026-11-24）。
  - 带切角造型的数字字体（曾用 Chakra Petch）。全站使用系统原生无衬线字体，数字开等宽，不自托管 Web 字体（2026-11-30 移除 MiSans 包）。
  - 偏绿的深黑/灰绿底色与绿色环境光（2026-11-30）。深色底统一用纯粹的中性黑白灰。
- 新的设计草稿和交互原型直接走 AI 环境内置的原型预览 / Artifact，不在本机另建 HTML 草稿文件（旧的本机草稿保留在已忽略的 `.local/design/`，不进仓库）。

## 按职责指定的库（已安装）

以 [`docs/development-plan.md`](../docs/development-plan.md) 第 2 节的表为准，版本以 `package-lock.json` 为准（全部锁定确切版本）。核心是 React + TypeScript、React Router 8（网站用框架模式预渲染，TOY 用哈希路由）+ Vite、Tailwind CSS v4、shadcn/ui（Radix 底座，组件源码在 `src/ui/`，`components.json` 指向那里）、Lucide、Motion、Zustand、Zod、Vitest、Playwright；命令面板用 cmdk，轻提示用 Sonner，class 合并用 tailwind-merge。2026-11-24 用户同意从 Astro 改为这一套。

- TypeScript 停在 6.0：typescript-eslint 8.74 只支持到 6.1 以下，TypeScript 7 要等它跟上再升。

## 部署与权威入口

- Cloudflare Pages 项目 `henji`（henjicc 这个 Cloudflare 账户）连接本仓库：生产分支 `main`，自动部署；构建命令 `npm run build:web`，输出目录 `build/client`，构建镜像 v3，环境变量 `NODE_VERSION=24`。其他分支自动生成预览地址。域名为 `henjihenji.com`、`www.henjihenji.com`、`henji.pages.dev`，DNS 也托管在这个账户。另一个 Cloudflare 账户里没有本站。上线那次的生产构建日志：Node 24.22.1，拉 B 站视频数据被 412 拦了 5 次后成功。
- GitHub Pages：2026-11-24 作者决定关掉，不再发布本仓库。
- 预览项目：Cloudflare Pages 的 `henji-next`（henjicc 账户），只构建 `rebuild` 分支，`NODE_VERSION=24`，https://henji-next.pages.dev 。`henji` 本身已给每个分支生成预览，这个项目已经多余；删不删由作者决定。
- 独立静态源站自动同步：`.github/workflows/deploy-ecs.yml` 在推送 `main`（或手动于 `main` 分支触发）时先跑 `.githooks/pre-commit --all` 与 `npm run build:web`，再将 `build/client` 增量同步到独立静态源站；所有连接与目标路径信息均存在仓库 Secrets（`ECS_HOST` / `ECS_USER` / `ECS_SSH_KEY` / `ECS_SSH_KNOWN_HOSTS` / `ECS_REMOTE_DIR`），不写入仓库文件。
- 视频定时更新：`.github/workflows/update-videos.yml` 每天调一次 Cloudflare Pages 部署钩子，但钩子和仓库 Secret `CF_PAGES_DEPLOY_HOOK` 没建（视频不显示期间用不到），工作流没有 Secret 时只提示、正常退出。
- B 站 TOY：已有“转个格式”（`gszh`）；第 0 阶段的探针“痕迹工具箱测试”（`henji-toy-probe`，密码访问，id 58660860469248）已提交审核。发布用 B 站官方 Toy CLI（`toy create` / `toy update`）。工具箱和单个工具的 TOY 作者决定暂不发布，包用 `npm run toy -- <目标>` 打。`npm run toy` 只打包、检查、生成封面图标，`--preview` / `--publish` 只打印要执行的 CLI 命令，由作者确认后自己运行；每个 TOY 的 id 和路径记在 `toy/<目标>.json`，路径发布后不能改。第 0 阶段的探针包在 `.local/toy-probe/`（不进仓库）。
- 品牌：Logo 是“C”形线框，路径在 `src/ui/logo-path.ts`（取自 `icons/favicon.svg`，也是网站图标）。品牌色是 Logo 渐变里的天蓝，rgb(0,160,234) → rgb(6,182,255)，设计系统里叫 `sky`。
- 社交链接按「哔哩哔哩、抖音、小红书、YouTube」排序，均为作者公开的主页地址，属于网站内容；「说吧!」（`https://sayit.henjihenji.com/`）为作者同主体开源桌面语音工具，「痕迹 AI（PS 版）」（`https://henjihenji.com/t/henji-ai-ps/`）为作者同主体开源 Photoshop AI 插件。
- 允许提交媒体的目录以 `.githooks/media-allowlist` 为准：`imgs/`（场景照片 `BG01.webp` / `BG01-lqip.webp` / `BG01.jpg`，`src/pages/scene.ts` 与 `src/design/global.css` 引用）、`icons/`（网站图标 `favicon.svg`、首页矢量字标 `wordmark.svg`、单色平台与系统图标精灵 `social.svg`、「说吧!」官方应用图标 `sayit.svg`、「痕迹 AI（PS 版）」品牌标识 `henji-ai-ps.svg` 与原版圆角徽标 `henji-ai-ps-tile.svg`、公安联网备案官方图标 `mps-beian.png`）。
- **备案号展示红线（用户明确规定，2026-12-28）**：ICP 备案号与公安联网备案号**仅允许挂载在主站首页（`/`，`handle.beian = true`）底部**；本仓库所有子路径（`/tools/`、`/about/`、`/t/*`、`/404`）以及同域其他子站/小工具/分享页一律不挂任何备案号。

## 已知陷阱

- **推送 `main` 就是上线。** Cloudflare Pages 会自动构建并发布 `main`，`.github/workflows/deploy-ecs.yml` 也会同步独立静态源站，所以推送前要用户确认（见下方协作例外）。
- 只有构建产物 `build/client` 会被公开访问，仓库根目录的文件不再直接发布。要随网站发布的静态文件放 `public/`。
- B 站图床（`i*.hdslb.com`）对带第三方 Referer 的请求返回 403，封面和头像的 `<img>` 必须 `referrerpolicy="no-referrer"`（`VideoCard` 已写死）。
- 首页首屏脚本预算 gzip 145KB（开发方案第 11 节），`build:web` 最后由 `scripts/home-budget.ts` 检查，超了构建失败。大块数据走路由 `loader`，重的代码按需加载。
- 浏览器本地存储按域名隔开。工具从子域名搬到主站后，访客在旧地址存的设置不会带过来。随机抽取在同一域名下，新版第一次打开时经 `platform.storage.legacy` 导入旧版的 `namePickerData` 名单（旧键不动）。
- 旧随机抽取注册过缓存优先的 Service Worker。`public/tools/random-picker/service-worker.js` 是它的自毁版本，只进网站构建；2026-11-24 上线，至少保留几个月再删。
- **TOY 和网站不是同一种运行环境**（依据官方文档，2026-11-24）：页面跑在 `/toy/<路径>/` 下，只能用相对路径；路由用哈希模式（`#/xxx`，官方推荐），分享深链只能带 query；只发布白名单后缀的文件（`.avif`、`.txt`、`.map` 等会被过滤）；当前账号包体上限 140MB。B 站内跳转、存相册、分享、设置记忆都走官方 SDK。所以页面和工具不能直接用 `window.open`、`localStorage`、`location`，统一走平台适配层（见开发方案第 3 节）。TOY 是否和 B 站主站同源还没在 App 里实测，实测前不往 TOY 的本地存储里放任何密钥。
- TOY 在 B 站 App 里实测（2026-11-24）：页面跑在 `www.bilibilitoy.com` 的 iframe 里；SDK 能力全部可用；剪贴板接口被拒；存相册没有系统提示；**手机侧滑返回会直接退出 TOY**，所以 TOY 里页面层级要浅、工具状态要随时保存。详见开发方案第 9 节。
- 本机的 `bili-toy-publisher` 技能有几处已经过时（说不能用 `#` 路由、包体 20MB、命令行脚本连 B 站内部地址）。TOY 的事以官方文档和官方 Toy CLI 为准。
- **TOY 的任何上传都要先经用户同意**，包括只拿预览链接（用户要求，2026-11-24）。每次发布还会生成一条绑定的动态。
- **Tailwind CSS v4 位移/缩放过渡陷阱（用户强调零瞬移动效，2026-12-30）**：Tailwind v4 的 `translate-*` / `scale-*` / `rotate-*` 编译为独立 CSS 属性 `translate` / `scale` / `rotate`（不再走 `transform`），写 `transition-[transform,...]` 会导致悬停位移与缩放 0ms 瞬间跳变；交互卡片与按钮统一优先使用底层 `src/design/global.css` 的 `motion-surface` 或 `press`（两者已原生覆盖 `translate/scale/rotate/transform` 与常见材质属性），且使用 `press` 时不得再叠加覆盖 `transition-*` 类。
- 根目录的 `henjicc.github.io.zip` 是用户自己的备份，未跟踪。不要提交，也不要删除。
- `.trae/` 是以前用 Trae 编辑器留下的笔记，已被忽略。

## 运行与验证

- 长期开发服务（用户确认，2026-11-30）：改版迭代期间默认在本地启动 `npm run dev -- --host --port 5174 --strictPort`（http://localhost:5174/ 与 http://127.0.0.1:5174/ 双栈监听）供用户随时实时预览，确认效果后再推送 `main` 部署上线，不再每次改完都直接部署。
- 先 `npm install`（Node ≥ 22.22；`.node-version` 写的是 24；Cloudflare Pages 用环境变量 `NODE_VERSION=24`）。命令：
  - `npm run dev`：本地开发网站（React Router 开发服务器）。
  - `npm run build:web`：构建网站到 `build/client/`（每个页面预渲染成 HTML，另生成 Cloudflare Pages 用的 `404.html`）；`npm run preview` 在 http://localhost:4173/ 预览构建结果。只有 Cloudflare Pages 上（`CF_PAGES=1`）会先拉取视频数据，本地构建不改快照。
  - `npm run videos`：手动拉取最新视频数据覆盖 `src/content/videos.json`，看过 diff 再提交。
  - `npm run toy -- <toolbox | 工具 id>`：打 TOY 包到 `dist-toy/<目标>/` 并检查，封面和图标在 `dist-toy/<目标>-assets/`。从不上传。
  - `npm run check`：路由类型生成 + `tsc` + ESLint + Vitest。
  - `npm run e2e`：先构建网站和 TOY 工具箱，再用 Playwright 跑冒烟（网站桌面和手机、TOY 包挂在本地 `/toy/test/`）。浏览器用本机装的 Chrome。每次自己在 4173 / 4317 起服务、不复用已有的，端口被占时直接报错；并行的工作树用 `E2E_WEB_PORT` / `E2E_TOY_PORT` 换端口。
- 最低验证：改了代码跑 `npm run check`；改了页面、外壳或工具再跑 `npm run e2e`，并在浏览器里看一遍受影响的页面（桌面和手机宽度）。推送 `main` 后（用户确认之后）等 Cloudflare 构建完，打开 https://www.henjihenji.com/ 核对内容。

## 协作例外

- AI 规则入口只有 `AGENTS.md`，不建 `CLAUDE.md`（用户要求，2026-11-24）。
- 提交照 Git 规则主动做；推送 `main` 会自动部署上线，所以每次推送前都要用户确认。这条覆盖 `git-workflow.md` 里“主动推送当前上游”的默认授权。
- 私人内容门禁的本机路径和保密词条还没登记（用户尚未提供）；得知时登记进 `.git/config`。
