import { useSyncExternalStore } from "react";
import { annualEntryYear, untilAnnualMidnight } from "@/shared/annual";

export function watchAnnualDay(change: () => void) {
  let timer = setTimeout(schedule, untilAnnualMidnight() + 50);
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(schedule, untilAnnualMidnight() + 50);
    change();
  }
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("pageshow", schedule);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", schedule);
    window.removeEventListener("pageshow", schedule);
  };
}

export function useAnnualYear() {
  return useSyncExternalStore(watchAnnualDay, annualEntryYear, annualEntryYear);
}
