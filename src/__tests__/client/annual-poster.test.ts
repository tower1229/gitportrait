import { afterEach, describe, expect, it, vi } from "vitest";
import { annualPoster } from "@/lib/annual/poster";
import { buildStory } from "@/lib/annual/story";
import { annualPath } from "@/shared/annual";

const link = "https://example.test" + annualPath(2024, "8".repeat(32));
function story(counts: number[], joined = "2022-01-01") {
  return buildStory({
    version: 1, year: 2024, login: "octocat", joined, contributions: counts,
    repositoryCount: 0, repositories: [], reviewed: 0,
  });
}

function canvasFixture({ noPhotos = false, fail = false } = {}) {
  const labels: string[] = [];
  const image = vi.fn();
  const encode = vi.fn();
  const ctx = {
    scale: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), setLineDash: vi.fn(),
    lineTo: vi.fn(), arc: vi.fn(), stroke: vi.fn(), setTransform: vi.fn(), translate: vi.fn(),
    save: vi.fn(), restore: vi.fn(), clip: vi.fn(), rect: vi.fn(), fill: vi.fn(), drawImage: image,
    bezierCurveTo: vi.fn(), createLinearGradient: () => ({ addColorStop: vi.fn() }),
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillText: (text: string) => { labels.push(text); },
  };
  const canvas = {
    width: 0, height: 0,
    getContext: () => ctx,
    toBlob(callback: (result: Blob | null) => void, type: string) {
      encode(this.width, this.height, type);
      callback(fail ? null : new Blob(["png"], { type }));
    },
  };
  const createElement = vi.fn(() => canvas);
  vi.stubGlobal("document", { createElement });
  vi.stubGlobal("Image", class {
    naturalWidth = 2430;
    naturalHeight = 1080;
    onload?: () => void;
    onerror?: () => void;
    set src(_url: string) {
      if (noPhotos) this.onerror?.();
      else this.onload?.();
    }
  });
  return { canvas, createElement, image, encode, labels, ctx };
}

afterEach(() => vi.unstubAllGlobals());

describe("annual poster export", () => {
  it("uses the same dates, labels and highlights as the film and releases the pixel buffer", async () => {
    const data = story(Array.from({ length: 366 }, (_, i) => i % 7 + 1));
    const { labels, canvas, encode, ctx } = canvasFixture();
    const blob = await annualPoster(data, link, new AbortController().signal);
    expect(blob.type).toBe("image/png");
    expect(encode).toHaveBeenCalledWith(1170, 2532, "image/png");
    expect(labels).toEqual(expect.arrayContaining(["@octocat", data.title, data.headline, data.highlight]));
    expect(labels).toContain("有效至 2025.11.30（北京时间）");
    for (const tag of data.tags) expect(labels).toEqual(expect.arrayContaining([tag.label, tag.day.date]));
    expect(ctx.bezierCurveTo).toHaveBeenCalledTimes(data.tags.length);
    expect(canvas).toMatchObject({ width: 0, height: 0 });
  });

  it("prints the scope of a verified night sample without presenting it as a yearly total", async () => {
    const { labels } = canvasFixture();
    const baseline = story(Array(36).fill(1));
    const data = buildStory({ ...baseline.snapshot, nightSample: { sampled: 180, commits: 11, nights: 4 } });
    await annualPoster(data, link, new AbortController().signal);
    expect(labels).toContain("抽样 180 次公开提交，11 次写在 4 个夜晚。");
  });

  it("gives a review-only account a PR chart or a scoped summary without calendar zeroes", async () => {
    const base = story(Array(366).fill(0)).snapshot;
    for (const reviewMonths of [undefined, Array(12).fill(3)]) {
      const { labels } = canvasFixture();
      const data = buildStory({ ...base, reviewed: 36, reviewMonths });
      await annualPoster(data, link, new AbortController().signal);
      expect(labels).toContain("另一双眼睛");
      expect(labels.join("")).toContain("参与评审");
      expect(labels.join("")).not.toMatch(/没有公开贡献|0 次贡献|贡献日历/);
      if (reviewMonths) expect(labels).toEqual(expect.arrayContaining(["01", "12"]));
    }
  });

  it("switches to a calendar for one day, a sample for a short history, and explicit text for no activity", async () => {
    const empty = canvasFixture({ noPhotos: true });
    await annualPoster(story([0]), link, new AbortController().signal);
    expect(empty.image).not.toHaveBeenCalled();
    expect(empty.labels).toContain("这一年还没有公开贡献记录。");
    expect(empty.labels.join("")).not.toContain("0 次贡献");
    const one = canvasFixture();
    await annualPoster(story([0, 7, 0]), link, new AbortController().signal);
    expect(one.labels).toEqual(expect.arrayContaining(["01.02", "01", "02", "03"]));
    const several = canvasFixture();
    await annualPoster(story([2, 3, 1, 5, 6, 2, 2, 4], "2024-01-01"), link, new AbortController().signal);
    expect(several.labels).toEqual(expect.arrayContaining(["01.01", "01.05", "01.08", "4 次"]));
    expect(several.labels).not.toContain("01.06");
  });

  it("skips allocation after dismissal and frees the canvas when PNG encoding fails", async () => {
    const { createElement, canvas } = canvasFixture({ fail: true });
    const cancel = new AbortController();
    const render = annualPoster(story([1]), link, cancel.signal);
    cancel.abort();
    await expect(render).rejects.toMatchObject({ name: "AbortError" });
    expect(createElement).not.toHaveBeenCalled();
    await expect(annualPoster(story([1, 1]), link, new AbortController().signal)).rejects.toThrow("export failed");
    expect(canvas).toMatchObject({ width: 0, height: 0 });
  });
});
