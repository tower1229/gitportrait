
import { useState, useEffect, lazy, Suspense } from "react";
import type { Props } from "react-github-calendar";
import { BlurFade } from "./blur-fade";

// Lazy import for the calendar component (named export)
const Calendar = lazy(() =>
  import("react-github-calendar").then((mod) => ({
    default: mod.GitHubCalendar,
  }))
);

export function GitHubCalendar(props: Props) {
  return (
    <Calendar
      {...props}
      errorMessage="暂时无法加载贡献日历。"
      labels={{
        months: Array.from({ length: 12 }, (_, i) => `${i + 1}月`),
        weekdays: ["日", "一", "二", "三", "四", "五", "六"],
        totalCount: props.year ? "{{year}} 年共 {{count}} 次贡献" : "近一年共 {{count}} 次贡献",
        legend: { less: "少", more: "多" },
      }}
    />
  );
}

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
