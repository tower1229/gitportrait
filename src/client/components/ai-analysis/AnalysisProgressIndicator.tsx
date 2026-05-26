/**
 * AnalysisProgressIndicator Component
 *
 * Progress indicator for 4-stage analysis pipeline using DaisyUI steps.
 */

import { useTranslation } from "react-i18next";
import type { AnalysisStage, AnalysisStatus } from "@/shared/types/ai/analysis";
import { getAnalysisStageFromStatus } from "@/shared/types/ai/analysis";

interface AnalysisProgressIndicatorProps {
  status: AnalysisStatus;
  stage?: AnalysisStage;
  progress?: number;
}

const STAGES: {
  id: AnalysisStage;
  label: string;
}[] = [
  { id: "analyzer", label: "Analyzer" },
  { id: "insight", label: "Insight" },
  { id: "gaze", label: "Gaze" },
  { id: "writer", label: "Slogan" },
];

function getStageIndex(stage?: AnalysisStage): number {
  if (!stage) return -1;
  return STAGES.findIndex((s) => s.id === stage);
}

function isStageCompleted(
  status: AnalysisStatus,
  stageId: AnalysisStage,
  currentIndex: number
): boolean {
  const stageIndex = STAGES.findIndex((s) => s.id === stageId);
  if (stageIndex < 0 || currentIndex < 0) return false;

  if (stageIndex < currentIndex) return true;

  switch (status) {
    case "ready_insight":
      return stageId === "analyzer";
    case "ready_gaze":
      return stageId === "analyzer" || stageId === "insight";
    case "ready_writer":
      return stageId !== "writer";
    default:
      return false;
  }
}

export function AnalysisProgressIndicator({
  status,
  stage,
}: AnalysisProgressIndicatorProps) {
  const { t } = useTranslation();
  const activeStage = getAnalysisStageFromStatus(status, stage);
  const currentStageIndex = getStageIndex(activeStage);

  return (
    <div className="w-full py-6">
      <ul className="steps steps-horizontal w-full">
        {STAGES.map((stageItem, index) => {
          const isActive = currentStageIndex === index;
          const isCompleted = isStageCompleted(
            status,
            stageItem.id,
            currentStageIndex
          );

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
