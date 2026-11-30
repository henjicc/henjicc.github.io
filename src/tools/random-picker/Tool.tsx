import { Shuffle, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStoresHydrated } from "~/shell/tool/persist";
import { ToolShell } from "~/shell/tool/ToolShell";
import { toast } from "~/ui/sonner";
import { Controls } from "./Controls";
import { warmUpFxGpu } from "./gpu-fx";
import { ImportDialog } from "./ImportDialog";
import { parseRosterBytes, RosterImportError, type ParsedSource } from "./logic/import";
import { canStart, nextRollingName, parseNames, pickOne, remainingPool } from "./logic/names";
import meta from "./meta";
import { PickerStage } from "./Stage";
import { DEFAULT_SETTINGS, persistedStores, useSession, useSettings } from "./store";

const FILE_LIMIT = 5 * 1024 * 1024;

export default function RandomPicker() {
  const ready = useStoresHydrated(persistedStores);
  const { noRepeat, intervalMs, fontScale, effect, drumView } = useSettings();
  const { namesText, picked } = useSession();
  const [rolling, setRolling] = useState<string | null>(null);
  const [neighbors, setNeighbors] = useState<[string | null, string | null]>([null, null]);
  const [revealKey, setRevealKey] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [pendingImport, setPendingImport] = useState<ParsedSource | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const names = useMemo(() => parseNames(namesText), [namesText]);
  const pool = useMemo(() => remainingPool(names, picked, noRepeat), [names, picked, noRepeat]);
  const running = rolling !== null;

  // 滚动的定时器每一帧读最新的池子：滚动途中改了名单或规则也不会抽到已经不该抽的人
  const poolRef = useRef(pool);
  useEffect(() => {
    poolRef.current = pool;
  }, [pool]);

  // 尽早预热 WebGPU 管线，打开即享受 60-120fps 特效
  useEffect(() => {
    void warmUpFxGpu();
    return () => clearInterval(timer.current);
  }, []);

  function setPicked(next: string[]) {
    useSession.setState({ picked: next });
  }

  function start() {
    const check = canStart(names, pool);
    if (!check.ok) {
      if (check.reason === "empty") toast.warning("名单还是空的，先填几个名字或导入表格");
      else toast.warning("名单里的人都抽过了", { action: { label: "重新开始", onClick: () => setPicked([]) } });
      return;
    }
    let shown = nextRollingName(pool, undefined);
    setRolling(shown ?? "");
    setNeighbors([nextRollingName(pool, shown) ?? null, nextRollingName(pool, shown) ?? null]);
    timer.current = setInterval(() => {
      const p = poolRef.current;
      const prev = shown;
      shown = nextRollingName(p, shown);
      setRolling(shown ?? "");
      if (p.length > 2) {
        const nextHint = nextRollingName(p, shown);
        setNeighbors([prev ?? null, nextHint ?? null]);
      } else {
        setNeighbors([null, null]);
      }
    }, intervalMs);
  }

  function stop() {
    clearInterval(timer.current);
    setRolling(null);
    setNeighbors([null, null]);
    const winner = pickOne(poolRef.current);
    if (winner === undefined) return;
    setPicked([...useSession.getState().picked, winner]);
    setRevealKey((k) => k + 1);
  }

  // 换名单会清掉抽取记录；轻提示里给一次撤销，所以不用先弹确认
  function replaceNames(next: string[], message: string) {
    const previous = useSession.getState();
    useSession.setState({ namesText: next.join("\n"), picked: [] });
    toast.success(message, {
      action: { label: "撤销", onClick: () => useSession.setState({ namesText: previous.namesText, picked: previous.picked }) },
    });
  }

  function appendNames(added: string[], message: string) {
    const previous = useSession.getState();
    const existing = parseNames(previous.namesText);
    useSession.setState({ namesText: [...existing, ...added].join("\n") });
    toast.success(message, {
      action: { label: "撤销", onClick: () => useSession.setState({ namesText: previous.namesText, picked: previous.picked }) },
    });
  }

  const handleImportFile = useCallback(async (f: File | undefined) => {
    if (!f) return;
    if (f.size > FILE_LIMIT) {
      toast.error("这个文件超过 5MB，名单一般用不了这么大，换一个试试");
      return;
    }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const parsed = parseRosterBytes(bytes, f.name);
      setPendingImport(parsed);
    } catch (error) {
      toast.error(error instanceof RosterImportError ? error.message : "这个文件读不出来，换成 .xlsx、.csv 或 .txt 再试");
    }
  }, []);

  // 整页支持拖入多格式名单文件
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragOver(false);
      void handleImportFile(e.dataTransfer?.files?.[0]);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [handleImportFile]);

  const last = picked.length - 1;
  const display = rolling ?? picked[last] ?? (names.length ? "准备好了" : "还没有名单");
  // 字号按名单里最长的名字算，滚动时不会忽大忽小；跟着舞台大小走，全屏时自动变大
  const longest = Math.min(12, Math.max(4, ...names.map((n) => n.length)));
  const fontSize = `calc(min(${(64 / longest).toFixed(2)}cqw, 18cqh) * ${fontScale / 100})`;

  function resetSettings() {
    clearInterval(timer.current);
    setRolling(null);
    setNeighbors([null, null]);
    useSettings.setState({ ...DEFAULT_SETTINGS });
    toast("已恢复默认");
  }

  return (
    <>
      <ToolShell
        tool={meta}
        ready={ready}
        immersive
        hideBottomBar
        hidePrivacyNote
        flushControls
        flushStage
        dragOver={dragOver}
        controls={
          <Controls
            namesCount={names.length}
            running={running}
            onPickFile={(f) => void handleImportFile(f)}
            onReplaceNames={replaceNames}
            onAppendNames={appendNames}
            onClearPicked={() => setPicked([])}
            onReset={resetSettings}
          />
        }
        summary={`名单 ${names.length} 人 · 已抽 ${picked.length} 人`}
        stage={({ fullscreen, toggleFullscreen }) => (
          <PickerStage
            display={display}
            neighbors={neighbors}
            picked={picked}
            fontSize={fontSize}
            running={running}
            revealKey={revealKey}
            effect={effect}
            drumView={drumView}
            fullscreen={fullscreen}
            onToggleFullscreen={toggleFullscreen}
            onToggleRun={running ? stop : start}
            onClearPicked={() => setPicked([])}
          />
        )}
        primary={{
          label: running ? "停下" : "开始抽取",
          icon: running ? Square : Shuffle,
          hotkey: "space",
          onClick: running ? stop : start,
        }}
        onReset={resetSettings}
      />

      <ImportDialog
        source={pendingImport}
        onClose={() => setPendingImport(null)}
        onConfirm={(list, mode) => {
          setPendingImport(null);
          if (mode === "replace") replaceNames(list, `已导入 ${list.length} 人`);
          else appendNames(list, `已追加 ${list.length} 人`);
        }}
      />
    </>
  );
}
