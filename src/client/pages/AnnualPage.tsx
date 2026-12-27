import { useEffect, useMemo, useState } from "react";
import type { AnnualSnapshot } from "@/shared/annual";
import type { Day } from "@/lib/annual/calendar";
import { buildStory } from "@/lib/annual/story";
import { BrandMark } from "@/components/ui/brand-mark";
import { Film } from "@/components/annual/Film";
import { Opening } from "@/components/annual/Opening";
import { Timeline } from "@/components/annual/Timeline";
import { Spotlight } from "@/components/annual/Spotlight";
import { Weekends } from "@/components/annual/Weekends";
import { Works } from "@/components/annual/Works";
import { Keepsake } from "@/components/annual/Keepsake";
import { PosterDialog } from "@/components/annual/PosterDialog";

interface PageProps {
  snapshot: AnnualSnapshot;
  url: string;
  hash?: string;
}

function selectedDay(days: Day[], hash: string) {
  const day = /^#day=(\d{1,3})$/.exec(hash);
  return day ? days[Number(day[1]) - 1] ?? null : null;
}

function shareLink(url: string, day: Day | null) {
  return day ? url + "#day=" + (day.index + 1) : url;
}

export function AnnualPage({ snapshot, url, hash = "" }: PageProps) {
  const story = useMemo(() => buildStory(snapshot), [snapshot]);
  const [picked, setPicked] = useState(() => selectedDay(story.calendar.days, hash));
  const [poster, setPoster] = useState(false);
  function pick(day: Day) {
    const link = shareLink(url, day);
    if (window.location.href !== link) history.replaceState(history.state, "", link);
    setPicked(day);
  }

  useEffect(() => {
    function updateDate() {
      setPicked(selectedDay(story.calendar.days, window.location.hash));
      setPoster(false);
    }
    window.addEventListener("hashchange", updateDate);
    return () => window.removeEventListener("hashchange", updateDate);
  }, [story]);
  return (
    <>
      <Film story={story}>
        <Opening story={story} />
        {story.showTime && <Timeline story={story} onPick={pick} />}
        <Spotlight story={story} onPick={pick} />
        {story.showWeekends && <Weekends story={story} />}
        {story.works.length > 0 && <Works story={story} />}
        <Keepsake story={story} picked={picked} onPoster={() => setPoster(true)} />
      </Film>
      {poster && (
        <PosterDialog story={story} url={shareLink(url, picked)}
          onDismiss={() => setPoster(false)} />
      )}
    </>
  );
}

interface StateProps {
  message: string;
  loading?: boolean;
  onRetry?: () => void;
}

export function AnnualState({ message, loading, onRetry }: StateProps) {
  return (
    <main className="gp-film-state">
      <BrandMark size={47} />
      <h1>年度特别放映</h1>
      <p role={loading ? "status" : "alert"}>{message}</p>
      {onRetry && <button onClick={onRetry} type="button">重新打开</button>}
      {!loading && <a href="/">返回 GitPortrait 首页</a>}
    </main>
  );
}
