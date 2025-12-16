/**
 * PortraitDisplay Component
 *
 * 展示凝视画像文本
 */

import { useTranslation } from "react-i18next";

interface PortraitDisplayProps {
  text: string;
}

export function PortraitDisplay({ text }: PortraitDisplayProps) {
  const { t } = useTranslation();

  return (
    <details className="collapse collapse-arrow bg-base-200">
      <summary className="collapse-title text-sm font-medium flex items-center gap-2">
        <UserIcon />
        {t("portrait.portrait.label", "Portrait (Gaze Analysis)")}
      </summary>
      <div className="collapse-content">
        <div className="prose prose-sm max-w-none">
          <p className="text-sm text-base-content/80 whitespace-pre-wrap leading-relaxed">
            {text}
          </p>
        </div>
      </div>
    </details>
  );
}

function UserIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  );
}

