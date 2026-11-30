import { describe, expect, it } from "vitest";
import { computeDiff, createRuleStep, RULE_PRESETS, runPipeline, runRuleStep } from "./rules";

describe("纯本地规则引擎", () => {
  it("支持正则表达式、标志位、捕获组与非法正则安全提示", () => {
    const step = createRuleStep("regex", "r1");
    if (step.type !== "regex") throw new Error("unexpected");
    step.pattern = "\\[(\\w+)\\]";
    step.replacement = "<$1>";
    const ok = runRuleStep("hello [tag] and [v2]", step);
    expect(ok.error).toBeNull();
    expect(ok.hits).toBe(2);
    expect(ok.text).toBe("hello <tag> and <v2>");

    step.pattern = "[unclosed";
    const bad = runRuleStep("hello", step);
    expect(bad.error).not.toBeNull();
    expect(bad.text).toBe("hello");
  });

  it("普通文本替换不误触发 $& / $1 等正则替换语法", () => {
    const step = createRuleStep("regex", "r2");
    if (step.type !== "regex") throw new Error("unexpected");
    step.isRegex = false;
    step.pattern = "PRICE";
    step.replacement = "$&100";
    const res = runRuleStep("价格 PRICE 元", step);
    expect(res.text).toBe("价格 $&100 元");
    expect(res.hits).toBe(1);
  });

  it("空白、行去重排序前后缀、行过滤与排版规则按顺序流水线执行", () => {
    const ws = createRuleStep("whitespace", "s1");
    if (ws.type === "whitespace") {
      ws.trimLines = true;
      ws.removeEmpty = true;
      ws.collapseSpaces = true;
    }
    const lines = createRuleStep("lines", "s2");
    if (lines.type === "lines") {
      lines.dedupe = true;
      lines.sort = "asc";
      lines.numberLines = true;
    }
    const typo = createRuleStep("typography", "s3");
    if (typo.type === "typography") {
      typo.panguSpace = true;
      typo.fullToHalf = true;
    }

    const res = runPipeline("  AI模型2026  \n\n  AI模型2026\nＢ版测试  ", [ws, lines, typo]);
    expect(res.changed).toBe(true);
    expect(res.output).toBe("1. AI 模型 2026\n2. B 版测试");
  });

  it("按行过滤支持保留与删除两种模式", () => {
    const keep = createRuleStep("filter", "f1");
    if (keep.type === "filter") {
      keep.mode = "keep";
      keep.query = "ERROR";
    }
    expect(runRuleStep("INFO ok\nERROR bad\nWARN low", keep).text).toBe("ERROR bad");

    const drop = createRuleStep("filter", "f2");
    if (drop.type === "filter") {
      drop.mode = "drop";
      drop.query = "^#";
      drop.isRegex = true;
    }
    expect(runRuleStep("# 注释\n正文一\n# 注释二", drop).text).toBe("正文一");
  });

  it("提取模式支持 URL 去重提取与自定义正则提取", () => {
    const ext = createRuleStep("extract", "e1");
    if (ext.type === "extract") {
      ext.kind = "url";
      ext.dedupe = true;
    }
    const res = runRuleStep("见 https://example.com/a 和 https://example.com/a 还有 https://example.com/b", ext);
    expect(res.hits).toBe(2);
    expect(res.text).toBe("https://example.com/a\nhttps://example.com/b");
  });

  it("内置字幕清洗预设能去掉时间轴、注释与空行并做中英排版", () => {
    const preset = RULE_PRESETS.find((p) => p.id === "subtitle")!;
    let idx = 0;
    const steps = preset.createSteps(() => `p${idx++}`);
    const srt = "1\n00:00:01,000 --> 00:00:03,000\n大家好[笑声]\n\n2\n00:00:04,000 --> 00:00:06,000\n使用AI工具2026\n";
    const res = runPipeline(srt, steps);
    expect(res.output).toBe("大家好\n使用 AI 工具 2026");
  });

  it("实时 Diff 正确标出增删改并在大文本下安全退化不卡顿", () => {
    const { rows, truncated } = computeDiff("第一行\n旧文字内容\n第三行", "第一行\n新文字内容\n第三行\n新增行");
    expect(truncated).toBe(false);
    expect(rows.some((r) => r.kind === "mod" && r.seg.removed === "旧" && r.seg.added === "新")).toBe(true);
    expect(rows.some((r) => r.kind === "add" && r.text === "新增行")).toBe(true);

    const bigA = Array.from({ length: 900 }, (_, i) => `line-${i}`).join("\n");
    const bigB = Array.from({ length: 900 }, (_, i) => `line-${i}-x`).join("\n");
    const big = computeDiff(bigA, bigB);
    expect(big.truncated).toBe(true);
    expect(big.rows.length).toBe(800);
  });
});
