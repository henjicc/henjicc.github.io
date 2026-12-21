import { Layers, Mic, PlayCircle } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { henjiAiPs, sayIt, showVideos } from "~/content/site";
import { videoFile } from "~/content/video-data";
import { formatDuration } from "~/content/videos";
import { platform } from "~/platform";
import { liveTools, toolPath } from "~/tools/lookup";
import {
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMeta,
} from "~/ui/command";
import { Kbd } from "~/ui/kbd";
import { isToy, singleToolId } from "./env";
import { sitePages } from "./nav";
import { setPaletteOpen, usePalette } from "./palette";

// 命令面板：按组列出小工具、页面和视频，输入时按名称和拼音首字母过滤（拼音写在登记表的 keywords 里）。
// 按需加载（见 AppShell），所以 cmdk 和视频快照都不进首页首屏的包。

/** 最近几期视频。TOY 里只放工具，网站不显示视频时也没有这一组。 */
const latestVideos = isToy || !showVideos ? [] : videoFile.videos.slice(0, 6);

export default function CommandPalette() {
  const open = usePalette((s) => s.open);
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  function go(to: string) {
    setPaletteOpen(false);
    void navigate(to);
  }

  const pages = isToy ? [] : sitePages;
  const tools = singleToolId ? [] : liveTools;

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        setPaletteOpen(next);
        if (!next) setQuery("");
      }}
      label="搜索"
    >
      {/* 不写 autoFocus：交给 Radix 聚焦第一个输入框，它才记得住打开前的焦点，关上时还回去 */}
      <CommandInput value={query} onValueChange={setQuery} placeholder={isToy ? "搜索工具" : latestVideos.length ? "搜索工具、视频和页面" : "搜索工具和页面"} />
      <CommandList>
        <CommandEmpty>没有找到“{query}”</CommandEmpty>
        {tools.length ? (
          <CommandGroup heading="小工具">
            {!isToy ? (
              <>
                <CommandItem
                  value={`tool:${sayIt.id}`}
                  keywords={[sayIt.name, sayIt.id, ...sayIt.keywords]}
                  onSelect={() => {
                    setPaletteOpen(false);
                    platform.openExternal(sayIt.href);
                  }}
                >
                  <Mic aria-hidden />
                  <span>{sayIt.name}</span>
                  <CommandMeta>官网</CommandMeta>
                </CommandItem>
                <CommandItem
                  value={`tool:${henjiAiPs.id}`}
                  keywords={[henjiAiPs.name, henjiAiPs.id, ...henjiAiPs.keywords]}
                  onSelect={() => {
                    setPaletteOpen(false);
                    platform.openExternal(henjiAiPs.href);
                  }}
                >
                  <Layers aria-hidden />
                  <span>{henjiAiPs.name}</span>
                  <CommandMeta>官网</CommandMeta>
                </CommandItem>
              </>
            ) : null}
            {tools.map((t) => (
              <CommandItem key={t.id} value={`tool:${t.id}`} keywords={[t.name, t.id, ...t.keywords]} onSelect={() => go(isToy ? `/tools/${t.id}` : toolPath(t.id))}>
                <t.icon aria-hidden />
                <span>{t.name}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {pages.length ? (
          <CommandGroup heading="页面">
            {pages.map((p) => (
              <CommandItem key={p.path} value={`page:${p.path}`} keywords={[p.label, ...p.keywords]} onSelect={() => go(p.path)}>
                <p.icon aria-hidden />
                <span>{p.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {latestVideos.length ? (
          <CommandGroup heading="视频">
            {latestVideos.map((v) => (
              <CommandItem
                key={v.bvid}
                value={`video:${v.bvid}`}
                keywords={[v.title, v.bvid, "sp", "视频"]}
                onSelect={() => {
                  setPaletteOpen(false);
                  void platform.openBili("video", v.bvid);
                }}
              >
                <PlayCircle aria-hidden />
                <span className="min-w-0 truncate">{v.title}</span>
                <CommandMeta>{formatDuration(v.duration)}</CommandMeta>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      <CommandFooter>
        <span>
          <Kbd>↑↓</Kbd>移动
        </span>
        <span>
          <Kbd>Enter</Kbd>打开
        </span>
        <span>
          <Kbd>Esc</Kbd>关闭
        </span>
      </CommandFooter>
    </CommandDialog>
  );
}
