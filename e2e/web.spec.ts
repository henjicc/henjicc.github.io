import { showVideos } from "../src/content/site";
import { expect, test } from "./fixtures";

test("首页打开，工具箱列出随机抽取", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/痕继痕迹/);
  await expect(page.getByRole("heading", { level: 1, name: "痕继痕迹" })).toBeVisible();
  await page.goto("/tools/");
  await expect(page.getByRole("heading", { level: 1, name: "小工具" })).toBeVisible();
  await expect(page.getByRole("link", { name: /随机抽取/ })).toBeVisible();
});

// B 站图床对带第三方 Referer 的请求返回 403。这里拦下封面请求（不依赖外网），核对请求里确实没有 Referer。
const COVER = "https://*.hdslb.com/bfs/archive/**";
const coverBody = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#2a3a33"/></svg>';

test.describe(() => {
  let referers: (string | undefined)[] = [];
  test.beforeEach(async ({ page }) => {
    referers = [];
    await page.route(COVER, (route) => {
      referers.push(route.request().headers()["referer"]);
      return route.fulfill({ contentType: "image/svg+xml", body: coverBody });
    });
  });

  test("首页：首屏、频道数据、最新一期和最近的视频", async ({ page }) => {
    test.skip(!showVideos, "网站暂时不显示视频");
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "痕继痕迹" })).toBeVisible();
    await expect(page.getByText("粉丝", { exact: true })).toBeVisible();
    await expect(page.getByText("最新一期")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "最近的视频" })).toBeVisible();
    // 最新一期 + 最近 6 期
    const covers = page.locator('a[href^="https://www.bilibili.com/video/"] img');
    await expect(covers).toHaveCount(7);
    for (const img of await covers.all()) {
      await expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
      await expect(img).toHaveAttribute("src", /^https:\/\/i\d\.hdslb\.com\/bfs\/archive\/.+@672w_378h_1c\.webp$/);
    }
    // 最新一期在首屏，封面要真的加载出来，而且请求不带 Referer
    await expect.poll(() => covers.first().evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(referers.length).toBeGreaterThan(0);
    expect(referers.every((r) => r === undefined)).toBe(true);
    await page.getByRole("link", { name: /全部视频/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "作品" })).toBeVisible();
  });

  test("作品：列出全部视频，能按播放量排序", async ({ page }) => {
    test.skip(!showVideos, "网站暂时不显示视频");
    await page.goto("/works/");
    const titles = page.locator('a[href^="https://www.bilibili.com/video/"] h3');
    await expect(titles.first()).toBeVisible();
    const count = await titles.count();
    expect(count).toBeGreaterThan(6);
    await expect(page.locator('a[href^="https://www.bilibili.com/video/"] img[referrerpolicy="no-referrer"]')).toHaveCount(count);
    const newest = await titles.first().textContent();
    await page.getByRole("radio", { name: "最多播放" }).click();
    await expect(titles.first()).not.toHaveText(newest ?? "");
  });
});

test.describe("不显示视频时", () => {
  test.skip(showVideos, "只在关掉视频时检查");
  test.use({ allowDocument404: true });

  test("首页没有视频，静林首屏、自研产品展区、社交顺序与小工具首卡正常", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "痕继痕迹" })).toBeVisible();
    await expect(page.locator("header").first().getByText("痕继痕迹")).toHaveCount(0);
    await expect(page.getByText(/朋友关注/)).toHaveCount(0);
    const socialLinks = page.getByRole("navigation", { name: "社交平台" }).getByRole("link");
    await expect(socialLinks).toHaveText(["哔哩哔哩", "抖音", "小红书", "YouTube"]);
    const heroProducts = page.getByRole("complementary", { name: "自研产品" });
    await expect(heroProducts.locator('a[href="https://henjicc.com/t/sayit/"]')).toBeVisible();
    await expect(heroProducts.locator('a[href="https://henjicc.com/t/henji-ai-ps/"]')).toBeVisible();
    const isWide = (page.viewportSize()?.width ?? 1280) >= 1200;
    if (isWide) {
      const community = page.getByRole("complementary", { name: "QQ 交流群" });
      const sayItGroup = community.getByRole("link", { name: /说吧! 交流群/ });
      const henjiGroup = community.getByRole("link", { name: /痕迹 AI 交流群/ });
      await expect(sayItGroup).toBeVisible();
      await expect(henjiGroup).toBeVisible();
      await expect(sayItGroup).toHaveAttribute("href", "https://qm.qq.com/q/NtUy2RvRyq");
      await expect(henjiGroup).toHaveAttribute("href", "https://qm.qq.com/q/KZgLVmDI4g");
      await expect(sayItGroup).toContainText("1137972128");
      await expect(henjiGroup).toContainText("924929840");
      await expect(community.getByAltText("说吧! 交流群 QQ 二维码")).toBeVisible();
      await expect(community.getByAltText("痕迹 AI 交流群 QQ 二维码")).toBeVisible();
    } else {
      const trigger = page.getByRole("button", { name: /交流群/ });
      await expect(trigger).toBeVisible();
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("heading", { name: "加入 QQ 交流群" })).toBeVisible();
      await expect(dialog.getByRole("link", { name: "说吧! 交流群" })).toHaveAttribute("href", "https://qm.qq.com/q/NtUy2RvRyq");
      await expect(dialog).toContainText("1137972128");
      await expect(dialog).toContainText("924929840");
      await expect(dialog.getByAltText("痕迹 AI 交流群 QQ 二维码")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
    await expect(page.getByRole("button", { name: "向下查看小工具" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "趁手的小工具" })).toBeVisible();
    await expect(page.locator("#tools a[data-glass-card]").first()).toContainText("说吧!");
    await expect(page.locator('a[href*="bilibili.com/video/"]')).toHaveCount(0);
    await expect(page.getByText("最新一期")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "作品" })).toHaveCount(0);
    await expect(page.locator('a[href^="/works"]')).toHaveCount(0);
    await expect(page.getByText(/想要别的工具/)).toHaveCount(0);
    await expect(page.getByRole("contentinfo")).not.toContainText("MiSans");
    await expect(page.getByRole("contentinfo")).toContainText("©");
  });

  test("/works/ 是 404 页，浏览器里跳过去也是", async ({ page }) => {
    const response = await page.goto("/works/");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "这里起雾了" })).toBeVisible();
    await page.goto("/about/");
    await expect(page.getByRole("heading", { level: 1, name: "关于" })).toBeVisible();
    await page.evaluate(() => (window as unknown as { __reactRouterDataRouter: { navigate: (to: string) => Promise<void> } }).__reactRouterDataRouter.navigate("/works/"));
    await expect(page.getByRole("heading", { name: "这里起雾了" })).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
  });
});

test("关于：介绍和各平台主页", async ({ page }) => {
  await page.goto("/about/");
  await expect(page.getByRole("heading", { level: 1, name: "关于" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "关注我" })).toBeVisible();
  for (const name of ["哔哩哔哩", "YouTube", "小红书", "抖音"]) {
    await expect(page.getByRole("main").getByRole("link", { name })).toBeVisible();
  }
});

test("全站固定纯暗色黑白灰，不显示明暗切换按钮", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /切换主题/ })).toHaveCount(0);
  const ground = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ground").trim());
  expect(ground).toBe("#090909");
});

test("从工具箱打开随机抽取，抽一次", async ({ page }) => {
  await page.goto("/tools/");
  await page.getByRole("link", { name: /随机抽取/ }).click();
  await expect(page).toHaveURL(/\/t\/random-picker\/$/);
  const start = page.getByRole("button", { name: "开始抽取" });
  await expect(start).toBeEnabled();
  await start.click();
  await page.getByRole("button", { name: "停下" }).click();
  const picked = page.getByLabel("已抽到").getByText(/\S/);
  await expect(picked).toHaveCount(1);
  // 空格键开始、再按一次停下；焦点在主按钮上时也只触发一次
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "停下" })).toBeVisible();
  await page.keyboard.press("Space");
  await expect(picked).toHaveCount(2);
  await expect(page.getByRole("button", { name: "开始抽取" })).toBeVisible();
});

test.describe(() => {
  test.use({ allowDocument404: true });
  // Pages 对 /tools/ 下更深的地址也返回 tools/404.html（由工具路由预渲染），浏览器里要匹配到同一条路由，
  // 否则水合失败、整页渲染两遍。/t/nope/ 见 cutover.web.spec.ts
  for (const path of ["/t/x/y/", "/t/random-picker/old.html"]) {
    test(`${path} 显示 404 页，只渲染一遍`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "这里起雾了" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("main")).toHaveCount(1);
    });
  }

  test("找不到的地址显示 404 页", async ({ page }) => {
    const response = await page.goto("/no-such-page/");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "这里起雾了" })).toBeVisible();
    await page.getByRole("link", { name: "回首页" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "痕继痕迹" })).toBeVisible();
  });
});
