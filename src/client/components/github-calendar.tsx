
import React, { useState, useEffect, lazy, Suspense } from "react";
import { BlurFade } from "./blur-fade";

// Lazy import for the calendar component (named export)
const GitHubCalendar = lazy(() =>
  import("react-github-calendar").then((mod) => ({
    default: mod.GitHubCalendar,
  }))
);

interface GitHubCalendarProps {
  username: string;
  year?: string;
}

const CalendarLoader = () => (
  <div className="h-[128px] animate-pulse bg-gray-800/50 rounded-lg" />
);

export function GitHubCalendarWrapper({ username, year }: GitHubCalendarProps) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <BlurFade delay={1100}>
      <div className="max-w-2xl mx-auto mt-8 bg-white/10 rounded-lg p-4">
        {!isMounted ? (
          <CalendarLoader />
        ) : (
          <Suspense fallback={<CalendarLoader />}>
            <GitHubCalendar
              username={username}
              colorScheme="dark"
              fontSize={12}
              blockSize={8}
              blockMargin={3}
              year={year ? parseInt(year) : undefined}
            />
          </Suspense>
        )}
      </div>
    </BlurFade>
  );
}
