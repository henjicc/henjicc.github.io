import { FolderOpen, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "~/ui/button";
import { cn } from "~/ui/lib/utils";

type FileDropProps = {
  onFiles: (files: File[]) => void;
  /** 如 "image/*"。 */
  accept?: string;
  multiple?: boolean;
  title?: string;
  action?: string;
  /** 不知道就选不对的格式限制，如“JPG、PNG、WebP，单张不超过 20MB”。 */
  formats?: string;
  /** 由外部（整页拖放）控制的拖入状态。 */
  over?: boolean;
  className?: string;
};

// 去卡片化投放区：常态轻盈融入平面，拖入文件时柔和点亮。
function FileDrop({ onFiles, accept, multiple, title = "把图片拖到这里", action = "打开图片", formats, over, className }: FileDropProps) {
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const isOver = over ?? dragging;
  return (
    <div
      data-over={isOver}
      className={cn(
        "vf grid min-h-52 content-center justify-items-center gap-3 rounded-lg bg-transparent px-6 py-8 text-center transition-colors duration-(--dur-base) ease-out data-[over=true]:bg-mist",
        className,
      )}
      onDragEnter={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        onFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <span className="grid size-11 place-items-center rounded-md bg-mist text-ink">
        <Upload aria-hidden className="size-5" />
      </span>
      <p className="m-0 text-[16px] leading-[1.4] font-bold text-ink">{title}</p>
      <Button size="sm" variant="primary" onClick={() => input.current?.click()}>
        <FolderOpen aria-hidden />
        {action}
      </Button>
      {formats ? <p className="m-0 text-caption text-ink-faint">{formats}</p> : null}
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}

export { FileDrop };
