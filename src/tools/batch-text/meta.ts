import { FileText } from "lucide-react";
import type { ToolMeta } from "../types";

export default {
  id: "batch-text",
  name: "批量文本处理",
  summary: "纯本地规则与正则批量清洗文本，也可接入大模型批量改写、翻译、总结。",
  icon: FileText,
  status: "live",
  keywords: ["plwb", "piliang", "regex", "正则", "清洗", "替换", "去重", "llm", "ai", "改写", "翻译", "总结", "大模型"],
  // 第一期只上网站：TOY 的来源被所有 TOY 共用，接口密钥没有安全的地方存
  toy: false,
  // 启用 AI 处理时文件内容会发到访客自己配置的大模型接口
  local: false,
} satisfies ToolMeta;
