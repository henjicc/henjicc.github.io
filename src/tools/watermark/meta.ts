import { Stamp } from "lucide-react";
import type { ToolMeta } from "../types";

export default {
  id: "watermark",
  name: "加个水印",
  summary: "给图片加文字或图片水印，画布直拖定位或整张无限平铺。",
  icon: Stamp,
  status: "live",
  keywords: ["jgsy", "syj", "sygj", "shuiyin", "jiageshuiyin", "watermark", "加个水印", "水印", "加水印", "图片"],
  toy: true,
} satisfies ToolMeta;
