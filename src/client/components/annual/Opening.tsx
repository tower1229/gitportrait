import { BrandMark } from "@/components/ui/brand-mark";
import { ease, type Frame } from "@/lib/annual/motion";
import type { AnnualStory } from "@/lib/annual/story";
import { Scene } from "./Film";

function expose({ leave, reduced }: Frame, stage: HTMLElement) {
  const scroll = reduced ? 0 : leave;
  stage.style.setProperty("--drift", scroll.toFixed(4));
  stage.style.setProperty("--rip", String(ease(0.02, 0.34, scroll)));
  stage.style.setProperty("--caption", String(1 - ease(0.17, 0.48, scroll)));
  stage.style.setProperty("--fade", String(1 - ease(0.45, 0.81, scroll)));
}

export function Opening({ story }: { story: AnnualStory }) {
  const { snapshot, calendar, photo } = story;
  return (
    <Scene className="gp-film-open" onFrame={expose}>
      <div className="gp-film-art" aria-hidden>
        <img
          src={photo.url}
          alt=""
          draggable={false}
          fetchPriority="high"
          onError={event => { event.currentTarget.hidden = true; }}
        />
        <div className="gp-film-dust">
          {Array.from({ length: 22 }, (_, i) => (
            <i key={i} style={{
              left: (i * 23 + calendar.total) % 100 + "%",
              top: (i * 17 + calendar.active) % 68 + "%",
              animationDelay: -i * 0.27 + "s",
            }} />
          ))}
        </div>
      </div>
      <header className="gp-film-brand">
        <a href="/" aria-label="返回 GitPortrait 首页"><BrandMark size={29} />GitPortrait</a>
        <span>VOL. {story.number}&emsp;/&emsp;{snapshot.year}</span>
      </header>
      <div className="gp-film-title">
        <span>年度特别放映</span>
        <h1>{story.title}</h1>
        <em>{snapshot.year}</em>
      </div>
      <div className="gp-film-lead">
        <div>
          <em>@{snapshot.login}</em><i aria-hidden />
          <span>{story.start} — {calendar.cutoff.date}</span>
        </div>
        <p>{story.intro}</p>
      </div>
      <div className="gp-film-stub" aria-hidden>
        <div>
          <div>代码肖像馆<span>{story.serial}</span></div>
          <strong>年度放映券</strong>
          <div><i className="gp-film-barcode" />一人一席</div>
        </div>
        <aside><em>№{story.number}</em><span>副券</span></aside>
      </div>
      <p className="gp-film-hint">向上滑动，开始放映<i aria-hidden /></p>
    </Scene>
  );
}
