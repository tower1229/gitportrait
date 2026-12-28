import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnualPage } from "@/client/pages/AnnualPage";
import { buildStory } from "@/lib/annual/story";
import { nearestDay } from "@/lib/annual/calendar";
import { featureCaption, featureIndex } from "@/lib/annual/feature";
import { timelineIndex } from "@/lib/annual/motion";
import { accountDays, annualFeature } from "@/shared/annual-theme";
import { isAnnualSnapshot, type AnnualSnapshot } from "@/shared/annual";

function snapshot(contributions: number[], fields: Partial<AnnualSnapshot> = {}): AnnualSnapshot {
  return {
    version: 1, year: 2024, login: "octocat", joined: "2021-01-01", contributions,
    repositories: [], repositoryCount: 0, reviewed: 0, ...fields,
  };
}
const daily = (n: number) => Array<number>(n).fill(1);
const still = (n: number) => Array<number>(n).fill(0);
const film = (data: AnnualSnapshot, hash?: string) =>
  renderToStaticMarkup(h(AnnualPage, { snapshot: data, url: "https://example.test/year/2024/" + "a".repeat(32), hash }));

const themes = [
  ["streak", "日复一日", snapshot([...daily(25), 0, ...daily(12)])],
  ["month", "最忙的二月", snapshot([...daily(9), ...still(22), ...daily(12).map(() => 3)])],
  ["weekend", "周末见", snapshot(Array.from({ length: 50 }, (_, i) => i % 7 >= 5 ? 2 : 0))],
  ["review", "另一双眼睛", snapshot(daily(366), { reviewed: 60, reviewMonths: Array(12).fill(5) })],
  ["debut", "第一卷胶片", snapshot([...still(350), ...daily(16)], { joined: "2024-12-16" })],
  ["single", "二月二十九日", snapshot([...still(59), 1, ...still(306)])],
  ["moments", "又见面了", snapshot([1, ...still(100), 1])],
  ["empty", "日历之外", snapshot(still(366))],
] as const;

describe("data-driven programming of an annual film", () => {
  it("commemorates the whole run, including its weekends, even when a later day is busier", () => {
    const data = snapshot([
      ...still(169), ...daily(36), 0, 2, ...daily(19), 0, 0, 90,
    ], { year: 2026 });
    const story = buildStory(data);
    expect(story.stamp?.date).toBe("07.24");
    expect(story.title).toBe("日复一日");
    expect(story.intro).toContain("36 天");
    expect(film(data)).toContain("5 个完整周末");
    expect(film(data)).not.toMatch(/留白|再次亮起|只空一格/);
    expect(film(data, "#day=207")).toContain("你选中的日期");
    expect(film(data, "#day=207")).toContain("这一天有 2 次贡献");
  });

  it.each(themes)("projects %s using just its snapshot, with no generated art or transition buttons", (kind, title, data) => {
    const story = buildStory(data);
    expect(isAnnualSnapshot(data, 2024)).toBe(true);
    expect(story.feature.kind).toBe(kind);
    expect(story.title).toBe(title);
    expect(story.photo.url).toMatch(/\.webp$/);
    expect(story.showTime).toBe(["month", "review", "weekend", "streak"].includes(kind));
    const html = film(data);
    expect(html).toContain(title);
    expect(html).toContain('fetchPriority="high"');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*>.*?生成年度海报<\/button>/);
    expect(html).toContain(`href="/p/${data.login}">查看个人档案`);
    expect(html).toContain(`截至 ${data.year}.${story.calendar.cutoff.date}`);
    expect(html).not.toMatch(/NaN|undefined|Infinity|\/api\/ai|user-token/);
    expect(html.includes("这一年的刻度")).toBe(story.showTime);
    expect([
      story.title, story.chapter, story.intro, story.highlight, story.deck,
      story.closing, story.stampLabel, story.stampDetail, ...story.tags.map(tag => tag.caption),
    ].join("")).not.toContain("我");
    for (let i = 0; i <= 100; i++) {
      const index = featureIndex(story, i / 100);
      const caption = featureCaption(story, index);
      expect(JSON.stringify(caption)).not.toMatch(/NaN|undefined|Infinity|我/);
      if (story.showTime) {
        const day = timelineIndex(story.tags, story.calendar.events, i / 100, false);
        expect(story.calendar.days[day].count).toBeGreaterThan(0);
      }
    }
  });

  it("selects up to three longest runs chronologically, without joining across gaps", () => {
    const story = buildStory(snapshot([...daily(22), 0, ...daily(7), 0, 0, ...daily(25), 0, ...daily(21)]));
    expect(story.feature.kind).toBe("streak");
    expect(story.reels.map(r => [r.from.index, r.to.index, r.length])).toEqual([[0, 21, 22], [32, 56, 25], [58, 78, 21]]);
    expect(story.stamp?.index).toBe(56);
    expect(featureIndex(story, .5)).toBe(1);
    expect(featureCaption(story, 1).metric).toBe("25 次贡献");
    expect(buildStory(snapshot([...daily(40), 0, 0, ...daily(60)])).stamp?.index).toBe(101);
    expect(buildStory(snapshot([...daily(23), 0, ...daily(6)])).reels).toHaveLength(1);
    expect(buildStory(snapshot([...daily(14), 0, ...daily(14)])).stamp?.index).toBe(13);
    expect(annualFeature(snapshot(daily(13))).kind).toBe("month");
  });

  it("also recognises quiet weekly consistency without inventing weekends or implying daily work", () => {
    const weekdays = Array.from({ length: 26 * 7 }, (_, i) => Number(i % 7 === 0 || i % 7 === 4));
    const story = buildStory(snapshot(weekdays));
    expect(story.title).toBe("每周见");
    expect(story.reels).toMatchObject([{ weekly: true, length: 26, active: 52, total: 52, weekend: 0 }]);
    expect(story.stamp?.index).toBe(179);
    expect(story.showWeekends).toBe(false);
    expect(annualFeature(snapshot(weekdays.slice(0, -7))).kind).toBe("month");
    expect(film(snapshot(weekdays))).not.toMatch(/gp-film-evening|每天都来/);
  });

  it("counts distinct weekends including a lone Sunday at the start and a Saturday at the cutoff", () => {
    const data = snapshot([1, ...still(5), 2, 3, ...still(5), 4], { year: 2023 });
    const { calendar } = buildStory(data);
    expect(calendar).toMatchObject({ weekends: 3, weekendDays: 4, fullWeekends: 1, weekend: 10 });
    expect(calendar.weekendPairs).toEqual([
      { week: 0, saturday: false, sunday: true }, { week: 1, saturday: true, sunday: true },
      { week: 2, saturday: true, sunday: false },
    ]);
    const saturday = buildStory(snapshot([100, ...still(4), 1, ...still(6), 3, ...still(6), 2]));
    expect(saturday.feature.kind).toBe("weekend");
    expect(saturday.stamp).toMatchObject({ week: "周六", count: 3 });
    expect(featureIndex(saturday, 1)).toBe(5);
    expect(annualFeature(snapshot([1, 1, 1, 1, 1, 0, 900])).kind).toBe("month");
  });

  it("only shows verified samples with a denominator, including when there is no weekend chapter", () => {
    const baseline = snapshot(daily(36));
    const nightSample = { sampled: 180, commits: 11, nights: 4 };
    const data = { ...baseline, nightSample };
    expect(isAnnualSnapshot(data, 2024)).toBe(true);
    expect(film(baseline)).not.toMatch(/夜间提交|个夜晚|gp-film-stars/);
    expect(film(data)).toContain("抽取的 180 次公开提交里，有 11 次写在夜里");
    expect(film(data)).toContain("4 个夜晚");
    const weekly = snapshot(Array.from({ length: 26 * 7 }, (_, i) => Number(i % 7 === 0)), { nightSample });
    expect(film(weekly)).toContain("gp-film-stars");
    expect(film(weekly)).not.toContain("gp-film-lights");
    for (const broken of [{ sampled: 181 }, { sampled: 9 }, { nights: 0 }, { nights: 5.5 }, { commits: 2 }]) {
      expect(isAnnualSnapshot({ ...data, nightSample: { ...nightSample, ...broken } }, 2024)).toBe(false);
    }
  });

  it("anchors a busy month to a real work even if the annual peak was outside that month", () => {
    const data = snapshot([...still(3), ...daily(12), ...still(16), 11], {
      repositoryCount: 2,
      repositories: [
        { name: "one", language: null, created: "2024-01-04" },
        { name: "two", language: null, created: "2024-01-15" },
      ],
    });
    const story = buildStory(data);
    expect(story.calendar.peak.date).toBe("02.01");
    expect(story.title).toBe("一月的作品");
    expect(story.highlight).toContain("连续 12 天");
    expect(story.stamp?.date).toBe("01.15");
    expect(featureCaption(story, featureIndex(story, .5)).detail).toContain("two");
    expect(story.stampDetail).toContain("two");
    expect([story.intro, story.highlight, story.stampDetail, featureCaption(story, 14).detail,
      ...story.tags.map(tag => tag.caption)].join("")).not.toMatch(/我建了|各建了|我创建/);
    const debut = buildStory({ ...data, joined: "2024-01-01", contributions: data.contributions.slice(0, 31) });
    expect(debut.highlight).not.toMatch(/我建了|我创建/);
    expect(debut.highlight).toContain("2 个公开仓库");
  });

  it("does not present empty calendar metrics as a lack of contribution by reviewers", () => {
    const data = snapshot(still(366), { reviewed: 20 });
    expect(film(data)).toContain("另一双眼睛");
    expect(film(data)).not.toMatch(/<dd>0<\/dd>|没有公开贡献/);
  });

  it("commemorates returning for a new account and never assigns a review to an unknown day", () => {
    const debut = buildStory(snapshot([1, 0, 2, 99], { joined: "2024-01-01" }));
    expect(debut.stamp?.date).toBe("01.03");
    expect(debut.stampDetail).toContain("2 天后");
    const review = snapshot(daily(366), { reviewed: 65, reviewMonths: [10, ...daily(11).map(() => 5)] });
    const story = buildStory(review);
    expect(story.stamp).toBeNull();
    expect(story.stampMonth).toBe(0);
    expect(story.stampLabel).toContain("一月发起");
    expect(buildStory({ ...review, reviewMonths: undefined }).stampMonth).toBeUndefined();
    expect(buildStory({ ...review, reviewed: 60, reviewMonths: Array(12).fill(5) }).stampMonth).toBeUndefined();
  });

  it("keeps dates stable across leap years, sparse days, adjacent highlights and ties", () => {
    const story = buildStory(snapshot([...daily(58), 11, 11, ...daily(306)]));
    const { calendar, tags } = story;
    expect(calendar.days[59]).toMatchObject({ date: "02.29", week: "周四", column: 11 });
    expect(calendar.days[60].date).toBe("03.01");
    expect(calendar.peak.index).toBe(58);
    expect(calendar.cutoff.date).toBe("12.31");
    expect(calendar.cutoff.streak).toBe(366);
    expect(calendar.total).toBe(386);
    expect(calendar.bars).toHaveLength(72);
    expect(tags).toHaveLength(3);
    expect(tags.map(t => t.label)).toContain("连续 366 天");
    expect(tags.slice(1).every((tag, i) => tag.day.column - tags[i].day.column >= 3)).toBe(true);
    expect(timelineIndex(tags, calendar.events, 0, false)).toBe(tags[0].day.index);
    expect(timelineIndex(tags, calendar.events, 1, true)).toBe(tags[2].day.index);
    expect(buildStory(snapshot([2, 1, 1, 1, 1, 1])).showTime).toBe(false);
  });

  it("selects the date under the finger even on a short February or a partial year's chart", () => {
    const { days } = buildStory(snapshot(daily(335))).calendar;
    expect(days.map(d => nearestDay(days, d.x))).toEqual(days.map(d => d.index));
    expect(nearestDay(days, 1)).toBe(334);
    expect(nearestDay(days, 0)).toBe(0);
    expect(days[nearestDay(days, 6 / 12 + .001)].date).toBe("07.01");
  });

  it("works at theme thresholds and has an honest fallback for missing monthly totals", () => {
    const newUser = snapshot(daily(31), { joined: "2024-01-01", reviewed: 50 });
    expect(accountDays(newUser)).toBe(31);
    expect(annualFeature(newUser).kind).toBe("debut");
    expect(annualFeature({ ...newUser, contributions: daily(32) }).kind).toBe("review");
    expect(annualFeature(snapshot(daily(120), { reviewed: 49 })).kind).toBe("review");
    expect(annualFeature(snapshot(daily(120), { reviewed: 29 })).kind).toBe("streak");
    expect(annualFeature(snapshot([1000, 1000], { reviewed: 50 })).kind).toBe("moments");
    expect(annualFeature(snapshot([0, 0, 0, 0, 0, 20, 1])).kind).toBe("moments");
    const missing = snapshot(daily(130), { reviewed: 60 });
    expect(film(missing)).toContain("分月明细暂不可用");
    expect(film(missing)).not.toContain("gp-film-routes");
  });

  it("uses distinct images for the cover and up to three works, with URL-safe repository links", () => {
    const data = snapshot(daily(366), {
      login: "a".repeat(39),
      repositoryCount: 12,
      repositories: ["one", "two", "a".repeat(100)].map(name => ({ name, language: "Rust", created: "2024-02-29" })),
    });
    const { works, photo } = buildStory(data);
    expect(new Set([photo.url, ...works.map(w => w.photo.url)]).size).toBe(4);
    expect(works[0].day?.date).toBe("02.29");
    expect(works[2].href).toBe(`https://github.com/${data.login}/${"a".repeat(100)}`);
    expect(film(data)).toContain("作品选映");
    expect(film(data, "#day=60")).toContain("你选中的日期");
    expect(film(data, "#day=0")).not.toContain("你选中的日期");
    expect(film(data, "#day=367")).not.toContain("你选中的日期");
  });

  it("rejects forged, malformed or out-of-year snapshots", () => {
    const data = snapshot(daily(366));
    for (const invalid of [
      { login: "../bad" }, { joined: "2024-02-30" }, { joined: "2026-01-01" },
      { contributions: [] }, { contributions: [1, -1] }, { contributions: [NaN] },
      { contributions: [1.5] }, { contributions: daily(367) }, { version: 2 },
      { reviewed: 12, reviewMonths: daily(11) }, { reviewed: 0, reviewMonths: daily(12) },
      { repositoryCount: 1, repositories: [{ name: "..", created: "2024-01-01", language: null }] },
    ]) expect(isAnnualSnapshot({ ...data, ...invalid }, 2024)).toBe(false);
    expect(isAnnualSnapshot({ ...data, year: 2023 }, 2023)).toBe(false);
  });
});
