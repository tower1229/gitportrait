/**
 * InsightDisplay Component
 *
 * 展示洞见分析文本（无折叠面板）
 */

interface InsightDisplayProps {
  text: string;
}

export function InsightDisplay({ text }: InsightDisplayProps) {
  return (
    <div className="prose prose-sm max-w-none">
      <p className="text-sm text-base-content/80 whitespace-pre-wrap leading-relaxed">
        {text}
      </p>
    </div>
  );
}
