/**
 * AnalysisProgressIndicator Component
 *
 * Progress indicator for 4-stage analysis pipeline using DaisyUI steps:
 * - Analyzer (0-25%)
 * - Insight (25-50%)
 * - Gaze (50-75%)
 * - Slogan (75-100%)
 */

import { useTranslation } from "react-i18next";
import type { AnalysisStage } from "@/shared/types/ai/analysis";

interface AnalysisProgressIndicatorProps {
  stage?: AnalysisStage;
  progress?: number;
}

const STAGES: {
  id: AnalysisStage | "idle";
  label: string;
  progress: number;
}[] = [
  { id: "analyzer", label: "Analyzer", progress: 25 },
  { id: "insight", label: "Insight", progress: 50 },
  { id: "gaze", label: "Gaze", progress: 75 },
  { id: "writer", label: "Slogan", progress: 100 },
];

export function AnalysisProgressIndicator({
  stage,
  progress,
}: AnalysisProgressIndicatorProps) {
  const { t } = useTranslation();

  // Determine current stage index
  const currentStageIndex = stage
    ? STAGES.findIndex((s) => s.id === stage)
    : -1;

  return (
    <div className="w-full py-6">
      {/* DaisyUI Steps */}
      <ul className="steps steps-horizontal w-full">
        {STAGES.map((stageItem, index) => {
          const isActive = currentStageIndex === index;
          const isCompleted = currentStageIndex > index;

          let stepClass = "step";
          if (isCompleted) {
            stepClass += " step-primary";
          } else if (isActive) {
            stepClass += " step-primary";
          }

          return (
            <li
              key={stageItem.id}
              className={stepClass}
              data-content={isCompleted ? "✓" : undefined}
            >
              <div className="flex flex-col items-center gap-1">
                <span className="text-xs font-medium">
                  {t(`analysis.stages.${stageItem.id}`, stageItem.label)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

