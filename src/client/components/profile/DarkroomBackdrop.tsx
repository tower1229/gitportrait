import { Waveform } from "@/components/ui/Waveform";
import type { Wallpaper } from "@/lib/poster/pool";

export function DarkroomBackdrop({
  wallpaper,
  hue,
  weeks,
  reverseLight = false,
}: {
  wallpaper: Wallpaper | null;
  hue: number;
  weeks: number[];
  reverseLight?: boolean;
}) {
  // During a switch the previous decoded frame is still on the easel.
  const url = wallpaper?.path || wallpaper?.picture.src;
  return (
    <>
      <div
        className="gp-scene gp-screen"
        style={{ color: reverseLight ? "#a9673347" : `hsl(${hue} 50% 31% / 36%)` }}
        aria-hidden
      >
        <div className="gp-project">
          {url && (
            <div
              className="gp-projection"
              data-scene={wallpaper?.portraitFrames ? "portrait" : "land"}
              data-reverse={reverseLight}
            >
              <img src={url} alt="" draggable={false} />
            </div>
          )}
        </div>
        <div className="gp-grain" />
      </div>
      <div className="gp-soundtrack" aria-hidden>
        <Waveform weeks={weeks} className="gp-score-wave" />
      </div>
    </>
  );
}
