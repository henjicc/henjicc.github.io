// 批量文本纯本地规则流水线与实时行内 Diff 引擎（零外部依赖、纯确定性、离线毫秒级执行）。

export type RegexFlags = {
  g: boolean;
  i: boolean;
  m: boolean;
  s: boolean;
};

export type RegexStep = {
  id: string;
  type: "regex";
  enabled: boolean;
  open: boolean;
  pattern: string;
  replacement: string;
  isRegex: boolean;
  flags: RegexFlags;
};

export type WhitespaceStep = {
  id: string;
  type: "whitespace";
  enabled: boolean;
  open: boolean;
  trimLines: boolean;
  removeEmpty: boolean;
  collapseEmpty: boolean;
  collapseSpaces: boolean;
};

export type LineSortMode = "none" | "asc" | "desc" | "len" | "rev";

export type LinesStep = {
  id: string;
  type: "lines";
  enabled: boolean;
  open: boolean;
  dedupe: boolean;
  sort: LineSortMode;
  prefix: string;
  suffix: string;
  numberLines: boolean;
};

export type FilterStep = {
  id: string;
  type: "filter";
  enabled: boolean;
  open: boolean;
  mode: "keep" | "drop";
  query: string;
  isRegex: boolean;
};

export type CaseMode = "none" | "upper" | "lower";

export type TypographyStep = {
  id: string;
  type: "typography";
  enabled: boolean;
  open: boolean;
  panguSpace: boolean;
  fullToHalf: boolean;
  caseMode: CaseMode;
};

export type ExtractKind = "url" | "email" | "phone" | "number" | "custom";

export type ExtractStep = {
  id: string;
  type: "extract";
  enabled: boolean;
  open: boolean;
  kind: ExtractKind;
  customPattern: string;
  dedupe: boolean;
};

export type RuleStep = RegexStep | WhitespaceStep | LinesStep | FilterStep | TypographyStep | ExtractStep;
export type RuleStepType = RuleStep["type"];

export type StepStat = {
  id: string;
  hits: number;
  changed: boolean;
  error: string | null;
};

export type PipelineResult = {
  output: string;
  stepStats: StepStat[];
  changed: boolean;
};

export const STEP_LABELS: Record<RuleStepType, string> = {
  regex: "查找与替换",
  whitespace: "空白与换行",
  lines: "去重 / 排序 / 前后缀",
  filter: "按行过滤",
  typography: "排版与大小写",
  extract: "正则提取",
};

export const REGEX_SNIPPETS: readonly { label: string; pattern: string; replacement: string; flags?: Partial<RegexFlags> }[] = [
  { label: "去 HTML 标签", pattern: "<[^>]+>", replacement: "" },
  { label: "去字幕时间轴", pattern: "^(?:\\d+\\r?\\n)?\\d{2}:\\d{2}:\\d{2}[,.]\\d{3}\\s*-->.*$", replacement: "", flags: { m: true } },
  { label: "去方括号注释", pattern: "\\[[^\\]]+\\]", replacement: "" },
  { label: "去 URL", pattern: "https?:\\/\\/\\S+", replacement: "" },
  { label: "去行首序号", pattern: "^\\s*\\d+[\\.、\\)]\\s*", replacement: "", flags: { m: true } },
];

export type RulePreset = {
  id: string;
  name: string;
  createSteps: (makeId: () => string) => RuleStep[];
};

export const RULE_PRESETS: readonly RulePreset[] = [
  {
    id: "subtitle",
    name: "字幕清洗",
    createSteps: (makeId) => [
      {
        id: makeId(),
        type: "regex",
        enabled: true,
        open: true,
        pattern: "^(?:\\d+\\r?\\n)?\\d{2}:\\d{2}:\\d{2}[,.]\\d{3}\\s*-->\\s*\\d{2}:\\d{2}:\\d{2}[,.]\\d{3}.*$",
        replacement: "",
        isRegex: true,
        flags: { g: true, i: false, m: true, s: false },
      },
      {
        id: makeId(),
        type: "regex",
        enabled: true,
        open: false,
        pattern: "\\[[^\\]]+\\]",
        replacement: "",
        isRegex: true,
        flags: { g: true, i: false, m: false, s: false },
      },
      {
        id: makeId(),
        type: "whitespace",
        enabled: true,
        open: false,
        trimLines: true,
        removeEmpty: true,
        collapseEmpty: false,
        collapseSpaces: true,
      },
      {
        id: makeId(),
        type: "typography",
        enabled: true,
        open: false,
        panguSpace: true,
        fullToHalf: false,
        caseMode: "none",
      },
    ],
  },
  {
    id: "strip-md",
    name: "去 Markdown / HTML",
    createSteps: (makeId) => [
      {
        id: makeId(),
        type: "regex",
        enabled: true,
        open: true,
        pattern: "<[^>]+>",
        replacement: "",
        isRegex: true,
        flags: { g: true, i: false, m: false, s: false },
      },
      {
        id: makeId(),
        type: "regex",
        enabled: true,
        open: false,
        pattern: "(?:^#{1,6}\\s+|\\*\\*|`|~~)",
        replacement: "",
        isRegex: true,
        flags: { g: true, i: false, m: true, s: false },
      },
      {
        id: makeId(),
        type: "whitespace",
        enabled: true,
        open: false,
        trimLines: true,
        removeEmpty: false,
        collapseEmpty: true,
        collapseSpaces: true,
      },
    ],
  },
  {
    id: "pangu",
    name: "中英排版",
    createSteps: (makeId) => [
      {
        id: makeId(),
        type: "typography",
        enabled: true,
        open: true,
        panguSpace: true,
        fullToHalf: true,
        caseMode: "none",
      },
      {
        id: makeId(),
        type: "whitespace",
        enabled: true,
        open: false,
        trimLines: true,
        removeEmpty: false,
        collapseEmpty: true,
        collapseSpaces: true,
      },
    ],
  },
  {
    id: "dedupe",
    name: "名单去重排序",
    createSteps: (makeId) => [
      {
        id: makeId(),
        type: "whitespace",
        enabled: true,
        open: false,
        trimLines: true,
        removeEmpty: true,
        collapseEmpty: false,
        collapseSpaces: true,
      },
      {
        id: makeId(),
        type: "lines",
        enabled: true,
        open: true,
        dedupe: true,
        sort: "asc",
        prefix: "",
        suffix: "",
        numberLines: false,
      },
    ],
  },
  {
    id: "extract-url",
    name: "提取链接",
    createSteps: (makeId) => [
      {
        id: makeId(),
        type: "extract",
        enabled: true,
        open: true,
        kind: "url",
        customPattern: "",
        dedupe: true,
      },
    ],
  },
];

export function createRuleStep(type: RuleStepType, id: string): RuleStep {
  switch (type) {
    case "regex":
      return { id, type: "regex", enabled: true, open: true, pattern: "", replacement: "", isRegex: true, flags: { g: true, i: false, m: true, s: false } };
    case "whitespace":
      return { id, type: "whitespace", enabled: true, open: true, trimLines: true, removeEmpty: false, collapseEmpty: true, collapseSpaces: true };
    case "lines":
      return { id, type: "lines", enabled: true, open: true, dedupe: true, sort: "none", prefix: "", suffix: "", numberLines: false };
    case "filter":
      return { id, type: "filter", enabled: true, open: true, mode: "keep", query: "", isRegex: false };
    case "typography":
      return { id, type: "typography", enabled: true, open: true, panguSpace: true, fullToHalf: false, caseMode: "none" };
    case "extract":
      return { id, type: "extract", enabled: true, open: true, kind: "url", customPattern: "", dedupe: true };
  }
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function unescapeReplacement(s: string): string {
  return s.replace(/\\([nt\\])/g, (_, ch: string) => (ch === "n" ? "\n" : ch === "t" ? "\t" : "\\"));
}

export function applyPanguSpace(text: string): string {
  return text
    .replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2")
    .replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, "$1 $2");
}

export function toHalfWidth(text: string): string {
  return text
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, " ");
}

const EXTRACT_PATTERNS: Record<Exclude<ExtractKind, "custom">, string> = {
  url: "https?:\\/\\/[^\\s<>\"'\\)\\]]+",
  email: "[\\w.+-]+@[\\w-]+\\.[\\w.-]+",
  phone: "(?<!\\d)1[3-9]\\d{9}(?!\\d)",
  number: "-?\\d+(?:\\.\\d+)?",
};

export function runRuleStep(text: string, step: RuleStep): { text: string; hits: number; error: string | null } {
  if (!step.enabled) return { text, hits: 0, error: null };

  if (step.type === "regex") {
    if (!step.pattern) return { text, hits: 0, error: null };
    try {
      const flags =
        (step.flags.g ? "g" : "") +
        (step.flags.i ? "i" : "") +
        (step.flags.m ? "m" : "") +
        (step.flags.s ? "s" : "");
      const src = step.isRegex ? step.pattern : escapeRegExp(step.pattern);
      const re = new RegExp(src, flags);
      const countRe = new RegExp(src, flags.includes("g") ? flags : `${flags}g`);
      const matches = text.match(countRe);
      const hits = matches ? (step.flags.g ? matches.length : Math.min(1, matches.length)) : 0;
      const rep = step.isRegex ? unescapeReplacement(step.replacement) : step.replacement;
      // 普通文本替换禁止 $& / $1 特殊语义干扰，直接按字面值替换
      const out = step.isRegex ? text.replace(re, rep) : text.replace(re, () => rep);
      return { text: out, hits, error: null };
    } catch (err) {
      return { text, hits: 0, error: err instanceof Error ? err.message : "正则表达式格式有误" };
    }
  }

  if (step.type === "whitespace") {
    let out = text.replace(/\r\n?/g, "\n");
    let lines = out.split("\n");
    if (step.trimLines) lines = lines.map((l) => l.trim());
    if (step.collapseSpaces) lines = lines.map((l) => l.replace(/[ \t]{2,}/g, " "));
    if (step.removeEmpty) lines = lines.filter((l) => l.length > 0);
    out = lines.join("\n");
    if (step.collapseEmpty && !step.removeEmpty) out = out.replace(/\n{3,}/g, "\n\n");
    return { text: out, hits: out === text ? 0 : 1, error: null };
  }

  if (step.type === "lines") {
    let lines = text.replace(/\r\n?/g, "\n").split("\n");
    if (step.dedupe) {
      const seen = new Set<string>();
      lines = lines.filter((l) => {
        if (seen.has(l)) return false;
        seen.add(l);
        return true;
      });
    }
    if (step.sort === "asc") lines = [...lines].sort((a, b) => a.localeCompare(b, "zh-CN"));
    else if (step.sort === "desc") lines = [...lines].sort((a, b) => b.localeCompare(a, "zh-CN"));
    else if (step.sort === "len") lines = [...lines].sort((a, b) => a.length - b.length);
    else if (step.sort === "rev") lines = [...lines].reverse();
    if (step.prefix || step.suffix || step.numberLines) {
      lines = lines.map((l, idx) => `${step.numberLines ? `${idx + 1}. ` : ""}${step.prefix}${l}${step.suffix}`);
    }
    const out = lines.join("\n");
    return { text: out, hits: out === text ? 0 : 1, error: null };
  }

  if (step.type === "filter") {
    if (!step.query) return { text, hits: 0, error: null };
    try {
      const re = step.isRegex ? new RegExp(step.query, "i") : null;
      const needle = step.query.toLowerCase();
      const lines = text.replace(/\r\n?/g, "\n").split("\n");
      const filtered = lines.filter((l) => {
        const matched = re ? re.test(l) : l.toLowerCase().includes(needle);
        return step.mode === "keep" ? matched : !matched;
      });
      const out = filtered.join("\n");
      return { text: out, hits: Math.abs(lines.length - filtered.length), error: null };
    } catch (err) {
      return { text, hits: 0, error: err instanceof Error ? err.message : "正则表达式格式有误" };
    }
  }

  if (step.type === "typography") {
    let out = text;
    if (step.fullToHalf) out = toHalfWidth(out);
    if (step.panguSpace) out = applyPanguSpace(out);
    if (step.caseMode === "upper") out = out.toUpperCase();
    else if (step.caseMode === "lower") out = out.toLowerCase();
    return { text: out, hits: out === text ? 0 : 1, error: null };
  }

  if (step.type === "extract") {
    const pat = step.kind === "custom" ? step.customPattern : EXTRACT_PATTERNS[step.kind];
    if (!pat) return { text, hits: 0, error: null };
    try {
      const re = new RegExp(pat, "g");
      let matches: string[] = text.match(re) ?? [];
      if (step.dedupe) matches = [...new Set(matches)];
      return { text: matches.join("\n"), hits: matches.length, error: null };
    } catch (err) {
      return { text, hits: 0, error: err instanceof Error ? err.message : "正则表达式格式有误" };
    }
  }

  return { text, hits: 0, error: null };
}

export function runPipeline(input: string, steps: readonly RuleStep[]): PipelineResult {
  let current = input;
  const stepStats: StepStat[] = [];
  for (const step of steps) {
    const res = runRuleStep(current, step);
    stepStats.push({ id: step.id, hits: res.hits, changed: res.text !== current, error: res.error });
    current = res.text;
  }
  return { output: current, stepStats, changed: current !== input };
}

// ---------------------------------------------------------------------------
// 实时行级 + 行内 Diff 计算（带大文件退化保护，避免超长文本卡顿）
// ---------------------------------------------------------------------------

export type InlineSeg = {
  prefix: string;
  removed: string;
  added: string;
  suffix: string;
};

export type DiffRow =
  | { kind: "same"; lineNo: number; text: string }
  | { kind: "del"; text: string }
  | { kind: "add"; lineNo: number; text: string }
  | { kind: "mod"; lineNo: number; seg: InlineSeg };

function splitInlineDiff(before: string, after: string): InlineSeg {
  let start = 0;
  const minLen = Math.min(before.length, after.length);
  while (start < minLen && before[start] === after[start]) start++;
  let endA = before.length;
  let endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA--;
    endB--;
  }
  return {
    prefix: before.slice(0, start),
    removed: before.slice(start, endA),
    added: after.slice(start, endB),
    suffix: before.slice(endA),
  };
}

function isSimilarLine(a: string, b: string): boolean {
  const ta = a.trim();
  const tb = b.trim();
  if (!ta || !tb) return false;
  // 按字符集合交集比例判断是否属于同一行的微调，避免把被删除的时间轴与正文硬拼成一行修改
  const setA = new Set(ta.replace(/\s+/g, ""));
  const setB = new Set(tb.replace(/\s+/g, ""));
  if (!setA.size || !setB.size) return false;
  let shared = 0;
  for (const ch of setA) if (setB.has(ch)) shared++;
  const union = setA.size + setB.size - shared;
  return union > 0 && shared / union >= 0.35;
}

const MAX_LCS_CELLS = 240_000;

export function computeDiff(before: string, after: string): { rows: DiffRow[]; truncated: boolean } {
  const a = before.replace(/\r\n?/g, "\n").split("\n");
  const b = after.replace(/\r\n?/g, "\n").split("\n");
  const m = a.length;
  const n = b.length;

  // 超大文本直接按行线性对齐并截断前 800 行，保证输入正则时毫秒响应不掉帧
  if (m * n > MAX_LCS_CELLS) {
    const limit = Math.min(Math.max(m, n), 800);
    const rows: DiffRow[] = [];
    for (let i = 0; i < limit; i++) {
      const la = a[i];
      const lb = b[i];
      if (la === lb && la !== undefined) rows.push({ kind: "same", lineNo: i + 1, text: la });
      else if (la !== undefined && lb !== undefined && isSimilarLine(la, lb)) rows.push({ kind: "mod", lineNo: i + 1, seg: splitInlineDiff(la, lb) });
      else {
        if (la !== undefined) rows.push({ kind: "del", text: la });
        if (lb !== undefined) rows.push({ kind: "add", lineNo: i + 1, text: lb });
      }
    }
    return { rows, truncated: Math.max(m, n) > limit };
  }

  const dp = new Uint32Array((m + 1) * (n + 1));
  const stride = n + 1;
  for (let i = m - 1; i >= 0; i--) {
    const rowOff = i * stride;
    const nextOff = (i + 1) * stride;
    for (let j = n - 1; j >= 0; j--) {
      dp[rowOff + j] = a[i] === b[j] ? dp[nextOff + j + 1]! + 1 : Math.max(dp[nextOff + j]!, dp[rowOff + j + 1]!);
    }
  }

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  let lineNo = 1;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      rows.push({ kind: "same", lineNo: lineNo++, text: a[i]! });
      i++;
      j++;
    } else if (i < m && j < n && isSimilarLine(a[i]!, b[j]!)) {
      rows.push({ kind: "mod", lineNo: lineNo++, seg: splitInlineDiff(a[i]!, b[j]!) });
      i++;
      j++;
    } else if (i < m && (j === n || dp[(i + 1) * stride + j]! >= dp[i * stride + j + 1]!)) {
      rows.push({ kind: "del", text: a[i]! });
      i++;
    } else {
      rows.push({ kind: "add", lineNo: lineNo++, text: b[j]! });
      j++;
    }
  }
  return { rows, truncated: false };
}
