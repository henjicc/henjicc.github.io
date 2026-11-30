import { strToU8, zipSync } from "fflate";
import { expect, test } from "./fixtures";

function syntheticXlsxBuffer(): Buffer {
  const bytes = zipSync({
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets>
          <sheet name="研发组" sheetId="1" r:id="rId1"/>
          <sheet name="设计组" sheetId="2" r:id="rId2"/>
        </sheets>
      </workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
      </Relationships>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <si><t>编号</t></si>
        <si><t>姓名</t></si>
        <si><t>林雾</t></si>
        <si><t>陈光</t></si>
      </sst>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
          <row r="2"><c r="A2"><v>1</v></c><c r="B2" t="s"><v>2</v></c></row>
          <row r="3"><c r="A3"><v>2</v></c><c r="B3" t="s"><v>3</v></c></row>
        </sheetData>
      </worksheet>`,
    ),
    "xl/worksheets/sheet2.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1"><c r="A1" t="inlineStr"><is><t>白鹿</t></is></c></row>
          <row r="2"><c r="A2" t="inlineStr"><is><t>夏至</t></is></c></row>
        </sheetData>
      </worksheet>`,
    ),
  });
  return Buffer.from(bytes);
}

test("支持多工作表 Excel 导入解析、导入旁生成号码浮层、单行大字与礼花动效切换", async ({ page, isMobile }) => {
  test.skip(isMobile, "按桌面完整工作台核对");
  await page.goto("/tools/random-picker/");
  await expect(page.getByRole("button", { name: "开始抽取" })).toBeVisible();
  await expect(page.getByRole("button", { name: "全屏" })).toBeVisible();
  await expect(page.getByText("处理都在你的浏览器里，文件不会上传")).toHaveCount(0);

  // 「准备好了」始终单行显示，不折成两行
  const heroBox = await page.getByText("准备好了").boundingBox();
  expect(heroBox).not.toBeNull();
  expect(heroBox!.width).toBeGreaterThan(heroBox!.height * 2.2);

  // 1. 导入多工作表 Excel：自动识别姓名列、支持切工作表与导入
  await page.locator("input[type=file]").setInputFiles({
    name: "团队名单.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: syntheticXlsxBuffer(),
  });
  const dialog = page.getByRole("dialog", { name: /导入名单/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("共 2 人")).toBeVisible();
  await dialog.getByRole("button", { name: "设计组" }).click();
  await expect(dialog.getByRole("cell", { name: "白鹿" })).toBeVisible();
  await dialog.getByRole("button", { name: "研发组" }).click();
  await dialog.getByRole("button", { name: /导入名单/ }).click();
  await expect(page.locator("#picker-names")).toHaveValue("林雾\n陈光");

  // 2. 导入旁的「生成号码」原地浮层：支持前缀与替换名单
  await page.getByRole("button", { name: "生成号码" }).click();
  const popover = page.getByRole("dialog", { name: "生成号码" });
  await expect(popover).toBeVisible();
  await popover.getByLabel("结束").fill("5");
  await popover.getByLabel("前缀（可选）").fill("A-");
  await popover.getByRole("button", { name: "替换名单" }).click();
  await expect(page.locator("#picker-names")).toHaveValue("A-1\nA-2\nA-3\nA-4\nA-5");

  // 3. 设置页查看礼花动效与独立界面震动开关并抽取一次
  await page.getByRole("tab", { name: "设置" }).click();
  await expect(page.getByRole("switch", { name: "礼花与加速动效" })).toBeChecked();
  await expect(page.getByRole("switch", { name: "界面震动" })).toBeChecked();
  await page.getByRole("button", { name: "开始抽取" }).click();
  await page.getByRole("button", { name: "停下" }).click();
  await expect(page.getByLabel("已抽到").getByText(/^A-[1-5]$/)).toHaveCount(1);
});
