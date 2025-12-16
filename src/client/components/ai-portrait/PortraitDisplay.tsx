/**
 * PortraitDisplay Component
 *
 * 展示凝视画像文本（无折叠面板）
 */

interface PortraitDisplayProps {
  text: string;
}

export function PortraitDisplay({ text }: PortraitDisplayProps) {
  return (
    <div className="prose prose-sm max-w-none">
      <p className="text-sm text-base-content/80 whitespace-pre-wrap leading-relaxed">
        {text}
      </p>
    </div>
  );
}
