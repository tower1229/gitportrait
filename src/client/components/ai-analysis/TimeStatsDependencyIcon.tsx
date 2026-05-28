import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Info } from "lucide-react";
import type { TimeStatsSummary } from "@/shared/types";
import {
  getTimeStatsTooltipCopy,
  resolveLinesUnavailableHintMode,
} from "@/lib/time-stats-analysis-hints";
import { TimeStatsSettingsLink } from "./TimeStatsSettingsLink";

interface TimeStatsDependencyIconProps {
  timeStatsSummary?: TimeStatsSummary;
}

export function TimeStatsDependencyIcon({
  timeStatsSummary,
}: TimeStatsDependencyIconProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const copy = getTimeStatsTooltipCopy(
    resolveLinesUnavailableHintMode(timeStatsSummary)
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex items-center cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => {
          setTimeout(() => setIsOpen(false), 100);
        }}
        aria-label={t("portrait.analyzer.timeStatsAriaLabel", "Time data required")}
      >
        <Info className="h-3 w-3 text-base-content/50 hover:text-base-content/70 transition-colors" />
      </button>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max max-w-xs"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-3">
            <div className="max-w-xs text-sm space-y-1">
              <p className="font-medium">{t(copy.headlineKey)}</p>
              {copy.detailKey ? (
                <p className="text-xs text-base-content/70">{t(copy.detailKey)}</p>
              ) : null}
              <TimeStatsSettingsLink className="text-xs link link-primary link-hover" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
