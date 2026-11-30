// @vitest-environment jsdom
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  decodeTextBytes,
  extractFromTable,
  extractFromText,
  parseDelimitedTable,
  parseRosterBytes,
  RosterImportError,
  stripLeadingIndex,
} from "./import";

/** 用 fflate 现造一个标准最小 .xlsx 字节流用于测试（无外部文件依赖）。 */
function makeSyntheticXlsx(): Uint8Array {
  return zipSync({
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets>
          <sheet name="一班" sheetId="1" r:id="rId1"/>
          <sheet name="二班" sheetId="2" r:id="rId2"/>
        </sheets>
      </workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
      </Relationships>`,
    ),
    "xl/sharedStrings.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <si><t>学号</t></si>
        <si><t>姓名</t></si>
        <si><t>林小雾</t></si>
        <si><t>陈天光</t></si>
        <si><t>白鹿</t></si>
      </sst>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
          <row r="2"><c r="A2"><v>101</v></c><c r="B2" t="s"><v>2</v></c></row>
          <row r="3"><c r="A3"><v>102</v></c><c r="B3" t="s"><v>3</v></c></row>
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
}

describe("多格式名单解析引擎", () => {
  it("解析多工作表 Excel (.xlsx)，自动识别“姓名”列并跳过表头，支持切工作表与多列拼接", () => {
    const parsed = parseRosterBytes(makeSyntheticXlsx(), "年级名单.xlsx");
    expect(parsed.kind).toBe("table");
    if (parsed.kind !== "table") return;
    expect(parsed.sheets).toHaveLength(2);
    expect(parsed.sheets[0]!.name).toBe("一班");
    expect(parsed.suggestedColumn).toBe(1);
    expect(parsed.suggestedSkipHeader).toBe(true);

    expect(extractFromTable(parsed, { sheetIndex: 0, columns: [1], skipHeader: true, stripPrefix: false, dedupe: false })).toEqual([
      "林小雾",
      "陈天光",
    ]);
    // 多列拼接：学号 + 姓名
    expect(extractFromTable(parsed, { sheetIndex: 0, columns: [0, 1], skipHeader: true, stripPrefix: false, dedupe: false })).toEqual([
      "101 林小雾",
      "102 陈天光",
    ]);
    // 切换第二个工作表
    expect(extractFromTable(parsed, { sheetIndex: 1, columns: [0], skipHeader: false, stripPrefix: false, dedupe: false })).toEqual([
      "白鹿",
      "夏至",
    ]);
  });

  it("解析 CSV：支持引号转义、自动识别姓名列与全部非空单元格提取", () => {
    const csv = '序号,姓名,备注\n1,"张三,研发",组长\n2,李四,成员\n3,张三,重复测试\n';
    const parsed = parseRosterBytes(strToU8(csv), "team.csv");
    expect(parsed.kind).toBe("table");
    if (parsed.kind !== "table") return;
    expect(parsed.suggestedColumn).toBe(1);
    expect(parsed.suggestedSkipHeader).toBe(true);
    expect(extractFromTable(parsed, { sheetIndex: 0, columns: [1], skipHeader: true, stripPrefix: false, dedupe: false })).toEqual([
      "张三,研发",
      "李四",
      "张三",
    ]);
  });

  it("解析中文 GBK/GB18030 编码的 CSV 字节流不乱码", () => {
    // GBK 编码的 "张三\n李四"
    const gbkBytes = new Uint8Array([0xd5, 0xc5, 0xc8, 0xfd, 0x0a, 0xc0, 0xee, 0xcb, 0xc4]);
    expect(decodeTextBytes(gbkBytes)).toBe("张三\n李四");
  });

  it("解析 HTML 表格伪装的 .xls 文件；二进制老旧 .xls 给出明确提示", () => {
    const htmlXls = "<html><body><table><tr><th>序号</th><th>姓名</th></tr><tr><td>1</td><td>沈一舟</td></tr></table></body></html>";
    const parsed = parseRosterBytes(strToU8(htmlXls), "导出名单.xls");
    expect(parsed.kind).toBe("table");
    if (parsed.kind !== "table") return;
    expect(extractFromTable(parsed, { sheetIndex: 0, columns: [1], skipHeader: true, stripPrefix: false, dedupe: false })).toEqual(["沈一舟"]);

    const ole2 = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => parseRosterBytes(ole2, "old.xls")).toThrow(RosterImportError);
  });

  it("解析 JSON 对象数组与纯字符串数组", () => {
    const objJson = JSON.stringify({ list: [{ id: 1, name: "顾言" }, { id: 2, name: "宋知秋" }] });
    const p1 = parseRosterBytes(strToU8(objJson), "roster.json");
    expect(p1.kind).toBe("table");
    if (p1.kind === "table") {
      expect(p1.suggestedColumn).toBe(1);
      expect(extractFromTable(p1, { sheetIndex: 0, columns: [1], skipHeader: true, stripPrefix: false, dedupe: false })).toEqual(["顾言", "宋知秋"]);
    }

    const arrJson = JSON.stringify(["甲", "乙", "甲"]);
    const p2 = parseRosterBytes(strToU8(arrJson), "simple.json");
    expect(p2.kind).toBe("text");
    if (p2.kind === "text") {
      expect(extractFromText(p2.rawText, { mode: "lines", stripPrefix: false, dedupe: true })).toEqual(["甲", "乙"]);
    }
  });

  it("解析纯文本多种方式：按分隔符拆分、剥离接龙序号与去重", () => {
    const relay = "1. 林小雾\n2、陈天光\n[3] 许晨\n- 林小雾\n";
    const parsed = parseRosterBytes(strToU8(relay), "接龙.txt");
    expect(parsed.kind).toBe("text");
    if (parsed.kind !== "text") return;
    expect(parsed.suggestedStripPrefix).toBe(true);
    expect(extractFromText(parsed.rawText, { mode: "lines", stripPrefix: true, dedupe: true })).toEqual(["林小雾", "陈天光", "许晨"]);

    const inline = "张三、李四，王五;赵六";
    const pInline = parseRosterBytes(strToU8(inline), "一行.txt");
    expect(pInline.kind).toBe("text");
    if (pInline.kind === "text") {
      expect(pInline.suggestedMode).toBe("delimiters");
      expect(extractFromText(pInline.rawText, { mode: "auto", stripPrefix: false, dedupe: false })).toEqual(["张三", "李四", "王五", "赵六"]);
    }
    expect(stripLeadingIndex("05）白鹿")).toBe("白鹿");
    expect(parseDelimitedTable('"A""B",C\n1,2', ",")).toEqual([
      ['A"B', "C"],
      ["1", "2"],
    ]);
  });
});
