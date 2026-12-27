import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { AnnualStory } from "@/lib/annual/story";
import "./poster-dialog.css";

interface Props {
  story: AnnualStory;
  url: string;
  onDismiss: () => void;
}

interface Preview {
  source: string;
  file: File;
  shareable: boolean;
}

export function PosterDialog({ story, url, onDismiss }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [manual, setManual] = useState(false);
  const { login, year } = story.snapshot;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let source: string | undefined;
    async function render() {
      const { annualPoster } = await import("@/lib/annual/poster");
      if (signal.aborted) return;
      const blob = await annualPoster(story, url, signal);
      if (signal.aborted) return;
      const file = new File([blob], `GitPortrait-${login}-${year}.png`, { type: blob.type });
      source = URL.createObjectURL(file);
      const shareable = navigator.canShare?.({ files: [file] }) ?? false;
      setPreview({ source, file, shareable });
    }
    void render().catch(() => { if (!signal.aborted) setError(true); });
    return () => {
      controller.abort();
      if (source) URL.revokeObjectURL(source);
    };
  }, [story, url, login, year]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("回顾链接已复制");
    } catch {
      setManual(true);
      setFeedback("长按下方链接复制");
    }
  }
  async function share() {
    if (!preview) return;
    try {
      await navigator.share({ files: [preview.file], title: `@${login} 的 ${year} 年度回顾` });
    } catch (reason) {
      if (!(reason instanceof Error && reason.name === "AbortError")) setFeedback("请长按图片保存后分享");
    }
  }
  return (
    <Dialog label="年度海报" className="gp-film-popup" onDismiss={onDismiss}>
      <div>
        <header>年度海报 · 扫码回看<button type="button" onClick={onDismiss} aria-label="关闭预览">×</button></header>
        {preview
          ? <img src={preview.source} alt={`@${login} 的 ${year} 年度海报，${story.title}。${story.highlight}`} />
          : <p role="status">{error ? "海报生成失败，可以先复制回顾链接。" : "正在冲印年度海报…"}</p>}
        <div>
          {preview && <a href={preview.source} download={preview.file.name}>保存图片</a>}
          {preview?.shareable && <button type="button" onClick={share}>分享图片</button>}
          <button type="button" onClick={copy}>复制链接</button>
        </div>
        <small role="status">{feedback || `可长按保存，回顾有效至 ${year + 1} 年 11 月 30 日（北京时间）`}</small>
        {manual && <input readOnly aria-label="年度回顾链接" value={url} onFocus={event => event.target.select()} />}
      </div>
    </Dialog>
  );
}
