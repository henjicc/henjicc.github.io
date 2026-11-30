// 多格式名单解析引擎：支持 Excel (.xlsx/.ods/HTML-XML .xls)、CSV/TSV (UTF-8 与 GB18030 自动识别)、JSON 与纯文本/Markdown。
// 纯解析逻辑复用项目已有的 fflate，不引入额外大体积表格依赖，也不影响首页首屏预算。
import { unzipSync } from "fflate";

export type TableSheet = {
  name: string;
  /** 二维单元格矩阵，每行是一个字符串数组。 */
  rows: string[][];
};

export type TextSplitMode = "lines" | "delimiters" | "auto";

export type ParsedSource =
  | {
      kind: "table";
      filename: string;
      formatLabel: string;
      sheets: TableSheet[];
      /** 自动推荐的默认列索引（最像“姓名/名字”的那一列）。 */
      suggestedColumn: number;
      /** 是否检测到首行疑似表头。 */
      suggestedSkipHeader: boolean;
    }
  | {
      kind: "text";
      filename: string;
      formatLabel: string;
      rawText: string;
      /** 自动推荐的文本拆分模式。 */
      suggestedMode: TextSplitMode;
      /** 是否检测到大量前缀编号（如微信接龙 `1. 张三`）。 */
      suggestedStripPrefix: boolean;
    };

export type TableExtractOptions = {
  sheetIndex: number;
  /** 指定提取某几列（支持单列或多列拼接）；传 "all" 表示把整张表所有非空单元格都提取为名单。 */
  columns: number[] | "all";
  skipHeader: boolean;
  stripPrefix: boolean;
  dedupe: boolean;
  /** 多列拼接时的分隔符，默认空格。 */
  joiner?: string;
};

export type TextExtractOptions = {
  mode: TextSplitMode;
  stripPrefix: boolean;
  dedupe: boolean;
};

export class RosterImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RosterImportError";
  }
}

/** 剥离常见序号 / 接龙前缀 / Markdown 列表符号，例如 `1. 张三`、`02、李四`、`[3] 王五`、`- 赵六`。 */
export function stripLeadingIndex(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:[-*•·‣◦]\s+|\[\d+\]\s*|\(\d+\)\s*|（\d+）\s*|\d+\s*[.、,，:：)）]\s*)/, "")
    .trim();
}

/** 智能解码字节流：优先严格 UTF-8，若遇中文 Excel 导出的 GBK/GB18030 乱码字节则自动回退 GB18030。 */
export function decodeTextBytes(bytes: Uint8Array): string {
  // UTF-16 BOM 处理
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    try {
      return new TextDecoder("gb18030").decode(bytes).replace(/^\uFEFF/, "");
    } catch {
      return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    }
  }
}

/** 完整 RFC 4180 CSV/TSV 解析器：支持双引号包裹、引号内换行与双引号转义 `""`。 */
export function parseDelimitedTable(text: string, delimiter: "," | "\t" | ";"): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

/** 自动探测 CSV 分隔符（逗号 / 分号 / 制表符）。 */
function detectCsvDelimiter(text: string, filename: string): "," | "\t" | ";" {
  if (/\.tsv$/i.test(filename)) return "\t";
  const sample = text.split(/\r?\n/).slice(0, 8).join("\n");
  const tabs = (sample.match(/\t/g) ?? []).length;
  const commas = (sample.match(/,/g) ?? []).length;
  const semis = (sample.match(/;/g) ?? []).length;
  if (tabs > commas && tabs >= 2) return "\t";
  if (semis > commas && semis >= 2) return ";";
  return ",";
}

/** Excel 列字母转 0-based 索引：A → 0, Z → 25, AA → 26。 */
function colLettersToIndex(ref: string): number {
  const letters = /^([A-Z]+)/i.exec(ref)?.[1]?.toUpperCase();
  if (!letters) return -1;
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseXml(xmlText: string): Document {
  if (typeof DOMParser === "undefined") {
    throw new RosterImportError("当前环境不支持 XML 表格解析");
  }
  return new DOMParser().parseFromString(xmlText, "application/xml");
}

function xmlTextOf(el: Element): string {
  // 拼接所有 <t> 节点（兼容富文本单元格 <si><r><t>...</t></r></si>）
  const ts = el.getElementsByTagName("t");
  if (ts.length) {
    let out = "";
    for (let i = 0; i < ts.length; i++) out += ts[i]!.textContent ?? "";
    return out;
  }
  return el.textContent ?? "";
}

function decodeZipText(files: Record<string, Uint8Array>, path: string): string | null {
  const normalized = path.replace(/^\/+/, "");
  const exact = files[normalized];
  if (exact) return new TextDecoder("utf-8").decode(exact);
  const lower = normalized.toLowerCase();
  for (const [k, v] of Object.entries(files)) {
    if (k.toLowerCase() === lower) return new TextDecoder("utf-8").decode(v);
  }
  return null;
}

/** 解析现代 Excel 工作簿 (.xlsx / OOXML)。 */
export function parseXlsxBytes(bytes: Uint8Array): TableSheet[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new RosterImportError("这个 Excel 文件损坏或已加密，请另存为未加密的 .xlsx 或 .csv 再试");
  }

  // 1. 共享字符串表
  const sharedStrings: string[] = [];
  const sstXml = decodeZipText(files, "xl/sharedStrings.xml");
  if (sstXml) {
    const doc = parseXml(sstXml);
    const sis = doc.getElementsByTagName("si");
    for (let i = 0; i < sis.length; i++) sharedStrings.push(xmlTextOf(sis[i]!));
  }

  // 2. 关系映射 rId → worksheet 路径
  const relMap = new Map<string, string>();
  const relsXml = decodeZipText(files, "xl/_rels/workbook.xml.rels");
  if (relsXml) {
    const doc = parseXml(relsXml);
    const rels = doc.getElementsByTagName("Relationship");
    for (let i = 0; i < rels.length; i++) {
      const id = rels[i]!.getAttribute("Id");
      const target = rels[i]!.getAttribute("Target");
      if (id && target) {
        const clean = target.startsWith("/") ? target.slice(1) : target.startsWith("xl/") ? target : `xl/${target}`;
        relMap.set(id, clean);
      }
    }
  }

  // 3. 工作表列表
  const sheetEntries: { name: string; path: string }[] = [];
  const wbXml = decodeZipText(files, "xl/workbook.xml");
  if (wbXml) {
    const doc = parseXml(wbXml);
    const nodes = doc.getElementsByTagName("sheet");
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      const name = node.getAttribute("name") || `工作表 ${i + 1}`;
      const rid = node.getAttribute("r:id") ?? node.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
      const target = (rid && relMap.get(rid)) || `xl/worksheets/sheet${i + 1}.xml`;
      sheetEntries.push({ name, path: target });
    }
  }
  if (!sheetEntries.length) {
    const fallback = Object.keys(files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    fallback.forEach((path, i) => sheetEntries.push({ name: `工作表 ${i + 1}`, path }));
  }

  const sheets: TableSheet[] = [];
  for (const entry of sheetEntries) {
    const xml = decodeZipText(files, entry.path);
    if (!xml) continue;
    const doc = parseXml(xml);
    const rowNodes = doc.getElementsByTagName("row");
    const rows: string[][] = [];
    for (let r = 0; r < rowNodes.length; r++) {
      const cells = rowNodes[r]!.getElementsByTagName("c");
      const row: string[] = [];
      let nextCol = 0;
      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c]!;
        const ref = cell.getAttribute("r");
        const colIdx = ref ? colLettersToIndex(ref) : nextCol;
        const idx = colIdx >= 0 ? colIdx : nextCol;
        nextCol = idx + 1;

        const type = cell.getAttribute("t");
        let val: string;
        if (type === "s") {
          const v = cell.getElementsByTagName("v")[0]?.textContent;
          const si = v !== undefined && v !== null ? Number(v) : -1;
          val = Number.isInteger(si) && si >= 0 ? (sharedStrings[si] ?? "") : "";
        } else if (type === "inlineStr") {
          val = xmlTextOf(cell);
        } else if (type === "b") {
          const v = cell.getElementsByTagName("v")[0]?.textContent;
          val = v === "1" ? "TRUE" : "FALSE";
        } else {
          val = cell.getElementsByTagName("v")[0]?.textContent ?? "";
        }
        while (row.length <= idx) row.push("");
        row[idx] = val.trim();
      }
      if (row.some((v) => v.length > 0)) rows.push(row);
    }
    if (rows.length) sheets.push({ name: entry.name, rows });
  }
  return sheets;
}

/** 解析 OpenDocument 表格 (.ods)。 */
export function parseOdsBytes(bytes: Uint8Array): TableSheet[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new RosterImportError("这个 ODS 表格文件打不开，换一张或导出成 .xlsx / .csv 试试");
  }
  const xml = decodeZipText(files, "content.xml");
  if (!xml) return [];
  const doc = parseXml(xml);
  const tables = doc.getElementsByTagName("table:table");
  const sheets: TableSheet[] = [];
  for (let t = 0; t < tables.length; t++) {
    const table = tables[t]!;
    const name = table.getAttribute("table:name") || `工作表 ${t + 1}`;
    const rowNodes = table.getElementsByTagName("table:table-row");
    const rows: string[][] = [];
    for (let r = 0; r < rowNodes.length; r++) {
      const cells = rowNodes[r]!.getElementsByTagName("table:table-cell");
      const row: string[] = [];
      for (let c = 0; c < cells.length; c++) {
        const cell = cells[c]!;
        const repeat = Math.min(200, Math.max(1, Number(cell.getAttribute("table:number-columns-repeated") || "1")));
        const text = (cell.textContent ?? "").trim();
        // 行尾大量空占位单元格直接跳过
        if (!text && c === cells.length - 1) continue;
        for (let k = 0; k < repeat; k++) row.push(text);
      }
      if (row.some((v) => v.length > 0)) rows.push(row);
    }
    if (rows.length) sheets.push({ name, rows });
  }
  return sheets;
}

/** 兼容国内 OA/教务系统常导出的 HTML <table> 或 Excel 2003 XML 格式 .xls 文件。 */
function parseLegacyMarkupXls(text: string): TableSheet[] {
  if (typeof DOMParser === "undefined") return [];
  // Excel 2003 XML SpreadsheetML
  if (/<Workbook\b/i.test(text) && /<Worksheet\b/i.test(text)) {
    const doc = parseXml(text);
    const wsNodes = doc.getElementsByTagName("Worksheet");
    const sheets: TableSheet[] = [];
    for (let i = 0; i < wsNodes.length; i++) {
      const ws = wsNodes[i]!;
      const name = ws.getAttribute("ss:Name") || ws.getAttribute("Name") || `工作表 ${i + 1}`;
      const rowNodes = ws.getElementsByTagName("Row");
      const rows: string[][] = [];
      for (let r = 0; r < rowNodes.length; r++) {
        const cells = rowNodes[r]!.getElementsByTagName("Cell");
        const row: string[] = [];
        let nextCol = 0;
        for (let c = 0; c < cells.length; c++) {
          const cell = cells[c]!;
          const idxAttr = cell.getAttribute("ss:Index") ?? cell.getAttribute("Index");
          const idx = idxAttr ? Math.max(0, Number(idxAttr) - 1) : nextCol;
          nextCol = idx + 1;
          const val = (cell.getElementsByTagName("Data")[0]?.textContent ?? cell.textContent ?? "").trim();
          while (row.length <= idx) row.push("");
          row[idx] = val;
        }
        if (row.some((v) => v.length > 0)) rows.push(row);
      }
      if (rows.length) sheets.push({ name, rows });
    }
    return sheets;
  }
  // HTML table 伪装 .xls
  if (/<table\b/i.test(text)) {
    const doc = new DOMParser().parseFromString(text, "text/html");
    const tables = doc.querySelectorAll("table");
    const sheets: TableSheet[] = [];
    tables.forEach((tbl, idx) => {
      const rows: string[][] = [];
      tbl.querySelectorAll("tr").forEach((tr) => {
        const row = Array.from(tr.querySelectorAll("th, td")).map((td) => (td.textContent ?? "").trim());
        if (row.some((v) => v.length > 0)) rows.push(row);
      });
      if (rows.length) sheets.push({ name: `表格 ${idx + 1}`, rows });
    });
    return sheets;
  }
  return [];
}

/** 解析 JSON 名单（支持字符串数组、对象数组、以及 { data/list/names/items } 常见包裹结构）。 */
function parseJsonSource(text: string, filename: string): ParsedSource {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new RosterImportError("JSON 格式有误，检查后再试");
  }
  // 解包常见包装对象
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    const arrKey = ["names", "list", "items", "data", "members", "students", "users", "rows"].find((k) => Array.isArray(obj[k]));
    if (arrKey) data = obj[arrKey];
  }
  if (!Array.isArray(data) || !data.length) {
    throw new RosterImportError("JSON 里没有找到可用的名单数组");
  }
  if (data.every((item) => typeof item === "string" || typeof item === "number")) {
    const rawText = data.map((v) => String(v).trim()).filter(Boolean).join("\n");
    return { kind: "text", filename, formatLabel: "JSON 数组", rawText, suggestedMode: "lines", suggestedStripPrefix: false };
  }
  const objects = data.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object" && !Array.isArray(x)));
  if (!objects.length) {
    throw new RosterImportError("JSON 里没有可读的文本或对象记录");
  }
  const keys: string[] = [];
  for (const obj of objects) {
    for (const k of Object.keys(obj)) {
      if (!keys.includes(k)) keys.push(k);
    }
  }
  const rows: string[][] = [
    keys,
    ...objects.map((obj) =>
      keys.map((k) => {
        const v = obj[k];
        return v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v).trim();
      }),
    ),
  ];
  const sheet: TableSheet = { name: "JSON 记录", rows };
  return {
    kind: "table",
    filename,
    formatLabel: "JSON 对象列表",
    sheets: [sheet],
    suggestedColumn: suggestNameColumn(sheet.rows),
    suggestedSkipHeader: true,
  };
}

const HEADER_KEYWORDS = /^(?:姓名|名字|名称|昵称|成员|学生|员工|选手|人员|参赛者|用户名|name|full\s*name|username|nickname|member|student|person|title)$/i;
const META_HEADER_KEYWORDS = /^(?:序号|编号|id|no\.?|#|班级|部门|组别|分组|性别|电话|手机|邮箱|email|phone|score|分数|备注|状态|时间|日期)$/i;

/** 启发式判断首行是否像表头。 */
export function looksLikeHeaderRow(rows: string[][]): boolean {
  if (rows.length < 2) return false;
  const first = rows[0]!;
  const nonEmpty = first.filter(Boolean);
  if (!nonEmpty.length) return false;
  if (nonEmpty.some((cell) => HEADER_KEYWORDS.test(cell) || META_HEADER_KEYWORDS.test(cell))) return true;
  // 若首行全是文字而第二行开始出现纯数字序号，也大概率是表头
  const firstHasNumber = nonEmpty.some((c) => /^\d+$/.test(c));
  const secondHasNumber = (rows[1] ?? []).some((c) => /^\d+$/.test(c));
  return !firstHasNumber && secondHasNumber && nonEmpty.length >= 2;
}

/** 启发式推荐最可能是“名字”的那一列。 */
export function suggestNameColumn(rows: string[][]): number {
  if (!rows.length) return 0;
  const maxCols = Math.max(1, ...rows.map((r) => r.length));
  if (maxCols === 1) return 0;

  const first = rows[0]!;
  // 1. 表头直接命中姓名类关键词
  for (let c = 0; c < first.length; c++) {
    if (HEADER_KEYWORDS.test(first[c] ?? "")) return c;
  }

  // 2. 数据特征打分：优先非纯数字、非空率高、长度在 2–16 字符的列（中文人名加权）
  const startRow = looksLikeHeaderRow(rows) ? 1 : 0;
  const sample = rows.slice(startRow, startRow + 40);
  let bestCol = 0;
  let bestScore = -Infinity;
  for (let c = 0; c < maxCols; c++) {
    const header = first[c] ?? "";
    const vals = sample.map((r) => (r[c] ?? "").trim()).filter(Boolean);
    if (!vals.length) continue;
    let score = vals.length / sample.length;
    if (META_HEADER_KEYWORDS.test(header)) score -= 3;
    const numericRatio = vals.filter((v) => /^[\d\s\-+/.%]+$/.test(v)).length / vals.length;
    score -= numericRatio * 2.5;
    const nameLikeRatio = vals.filter((v) => /^[\u4e00-\u9fa5·]{2,6}$/.test(v) || /^[a-zA-Z][\w\s.-]{1,20}$/.test(v)).length / vals.length;
    score += nameLikeRatio * 2;
    const uniqueRatio = new Set(vals).size / vals.length;
    score += uniqueRatio;
    if (score > bestScore) {
      bestScore = score;
      bestCol = c;
    }
  }
  return bestCol;
}

/** 探测纯文本更适合按行还是按分隔符拆分，以及是否带编号前缀。 */
function analyzeText(rawText: string): { suggestedMode: TextSplitMode; suggestedStripPrefix: boolean } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // 只有少数几行但单行含大量逗号/顿号/分号 → 推荐按分隔符拆
  const delimCount = (rawText.match(/[,，、;；\t]/g) ?? []).length;
  const suggestedMode: TextSplitMode = lines.length <= 3 && delimCount >= 3 ? "delimiters" : "lines";
  const prefixCount = lines.filter((l) => stripLeadingIndex(l) !== l).length;
  const suggestedStripPrefix = lines.length >= 2 && prefixCount / lines.length >= 0.5;
  return { suggestedMode, suggestedStripPrefix };
}

/** 统一入口：根据文件后缀与内容魔数自动识别并解析多格式名单文件。 */
export function parseRosterBytes(bytes: Uint8Array, filename: string): ParsedSource {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const isOle2 = bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;

  if (ext === "xlsx" || ext === "xlsm" || (isZip && ext !== "ods")) {
    const sheets = parseXlsxBytes(bytes);
    if (!sheets.length) throw new RosterImportError("这个 Excel 表格里没有读到任何内容");
    return {
      kind: "table",
      filename,
      formatLabel: "Excel (.xlsx)",
      sheets,
      suggestedColumn: suggestNameColumn(sheets[0]!.rows),
      suggestedSkipHeader: looksLikeHeaderRow(sheets[0]!.rows),
    };
  }

  if (ext === "ods") {
    const sheets = parseOdsBytes(bytes);
    if (!sheets.length) throw new RosterImportError("这个 ODS 表格里没有读到任何内容");
    return {
      kind: "table",
      filename,
      formatLabel: "表格 (.ods)",
      sheets,
      suggestedColumn: suggestNameColumn(sheets[0]!.rows),
      suggestedSkipHeader: looksLikeHeaderRow(sheets[0]!.rows),
    };
  }

  if (ext === "xls") {
    if (isOle2) {
      throw new RosterImportError("暂不支持老旧二进制 .xls 格式，请在 Excel/WPS 里「另存为 .xlsx 或 .csv」后再导入");
    }
    const text = decodeTextBytes(bytes);
    const sheets = parseLegacyMarkupXls(text);
    if (sheets.length) {
      return {
        kind: "table",
        filename,
        formatLabel: "Excel (.xls)",
        sheets,
        suggestedColumn: suggestNameColumn(sheets[0]!.rows),
        suggestedSkipHeader: looksLikeHeaderRow(sheets[0]!.rows),
      };
    }
    // 有些系统把 CSV/TSV 命名成了 .xls，兜底按分隔表格解析
    const rows = parseDelimitedTable(text, detectCsvDelimiter(text, filename));
    if (rows.length) {
      return {
        kind: "table",
        filename,
        formatLabel: "表格 (.xls)",
        sheets: [{ name: "默认表格", rows }],
        suggestedColumn: suggestNameColumn(rows),
        suggestedSkipHeader: looksLikeHeaderRow(rows),
      };
    }
    throw new RosterImportError("这份 .xls 文件无法识别，请另存为 .xlsx 或 .csv 再试");
  }

  const text = decodeTextBytes(bytes);

  if (ext === "json") {
    return parseJsonSource(text, filename);
  }

  if (ext === "csv" || ext === "tsv") {
    const delim = detectCsvDelimiter(text, filename);
    const rows = parseDelimitedTable(text, delim);
    if (!rows.length) throw new RosterImportError("表格文件里没有读到任何内容");
    return {
      kind: "table",
      filename,
      formatLabel: ext === "tsv" ? "制表符表格 (.tsv)" : "CSV 表格",
      sheets: [{ name: "工作表 1", rows }],
      suggestedColumn: suggestNameColumn(rows),
      suggestedSkipHeader: looksLikeHeaderRow(rows),
    };
  }

  // .txt / .md / 其他纯文本：如果明显是 Markdown 表格或 Tab 多列表格，也可以直接作为文本或表格处理
  const { suggestedMode, suggestedStripPrefix } = analyzeText(text);
  return {
    kind: "text",
    filename,
    formatLabel: ext === "md" ? "Markdown 文本" : "纯文本",
    rawText: text,
    suggestedMode,
    suggestedStripPrefix,
  };
}

/** 按指定表格提取选项生成最终名单。 */
export function extractFromTable(source: Extract<ParsedSource, { kind: "table" }>, opts: TableExtractOptions): string[] {
  const sheet = source.sheets[opts.sheetIndex] ?? source.sheets[0];
  if (!sheet) return [];
  const startRow = opts.skipHeader && sheet.rows.length > 1 ? 1 : 0;
  const rows = sheet.rows.slice(startRow);
  const joiner = opts.joiner ?? " ";
  const raw: string[] = [];

  if (opts.columns === "all") {
    for (const row of rows) {
      for (const cell of row) {
        const cleaned = opts.stripPrefix ? stripLeadingIndex(cell) : cell.trim();
        if (cleaned) raw.push(cleaned);
      }
    }
  } else {
    const cols = opts.columns.length ? opts.columns : [0];
    for (const row of rows) {
      const parts = cols
        .map((c) => {
          const v = row[c] ?? "";
          return opts.stripPrefix ? stripLeadingIndex(v) : v.trim();
        })
        .filter(Boolean);
      const combined = parts.join(joiner).trim();
      if (combined) raw.push(combined);
    }
  }

  return opts.dedupe ? [...new Set(raw)] : raw;
}

/** 按指定文本解析模式生成最终名单。 */
export function extractFromText(rawText: string, opts: TextExtractOptions): string[] {
  const effectiveMode = opts.mode === "auto" ? analyzeText(rawText).suggestedMode : opts.mode;
  let items: string[];
  if (effectiveMode === "delimiters") {
    items = rawText
      .split(/[\r\n,，、;；\t]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    items = rawText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const cleaned = items.map((s) => (opts.stripPrefix ? stripLeadingIndex(s) : s)).filter(Boolean);
  return opts.dedupe ? [...new Set(cleaned)] : cleaned;
}

export const ROSTER_FILE_ACCEPT = ".xlsx,.xls,.ods,.csv,.tsv,.txt,.md,.json,text/plain,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
