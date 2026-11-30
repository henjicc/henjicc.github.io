import {
  biliUrl,
  browserFullscreen,
  downloadBlob,
  downloadCanvas,
  execCopy,
  localStore,
  onFullscreenChange,
  openWindow,
  readLocalJson,
  selectContents,
} from "./browser";
import type { Platform } from "./contract";

export function createWebPlatform(): Platform {
  return {
    kind: "web",
    async openBili(type, id) {
      openWindow(biliUrl(type, id));
    },
    openExternal: openWindow,
    async saveImage(image, filename) {
      if (image instanceof Blob) downloadBlob(image, filename);
      else await downloadCanvas(image, filename);
      return "downloaded";
    },
    async saveFile(blob, filename) {
      downloadBlob(blob, filename);
      return "downloaded";
    },
    async copyText(text, source) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          return "copied";
        }
      } catch {
        // 没有权限或不是安全上下文：退回老办法
      }
      if (execCopy(text)) return "copied";
      if (source) {
        selectContents(source);
        return "selected";
      }
      return "failed";
    },
    async readClipboardImages() {
      if (!navigator.clipboard?.read) return { kind: "unsupported" };
      try {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith("image/"));
          if (!imageType) continue;
          const blob = await item.getType(imageType);
          const ext = imageType.split("/")[1]?.replace("+xml", "") || "png";
          files.push(new File([blob], `剪贴板图片.${ext}`, { type: imageType }));
        }
        return files.length ? { kind: "ok", files } : { kind: "empty" };
      } catch (err) {
        if (err instanceof DOMException && err.name === "NotAllowedError") return { kind: "denied" };
        return { kind: "empty" };
      }
    },
    async readClipboardText() {
      if (!navigator.clipboard?.readText) return null;
      try {
        const text = await navigator.clipboard.readText();
        return text || null;
      } catch {
        return null;
      }
    },
    storage: {
      settings: localStore,
      local: localStore,
      // 设置直接写 localStorage，没有待发送的
      async flush() {
        return true;
      },
      async legacy(key) {
        return readLocalJson(key);
      },
    },
    setImmersive: browserFullscreen,
    onImmersiveChange: onFullscreenChange,
  };
}
