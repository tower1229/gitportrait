import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BingImg } from "@/components/bing-img";
import { useBackgroundStore } from "@/stores";

vi.mock("@/stores", async (importOriginal) => {
  const { useBackgroundStore } = await importOriginal<typeof import("@/stores")>();
  type State = ReturnType<typeof useBackgroundStore.getState>;

  // Read the live snapshot when rendering in the Node test environment.
  return {
    useBackgroundStore: Object.assign(
      <T>(select: (state: State) => T) => select(useBackgroundStore.getState()),
      useBackgroundStore,
    ),
  };
});

const localPhoto = /src="[^"]*\/(alpine|skyline|temple|signal)\.webp"/;

function renderBackground(backgroundId?: string | null, templateType = "linktree") {
  return renderToStaticMarkup(
    createElement(BingImg, { backgroundId, templateType, className: "absolute object-cover" }),
  );
}

afterEach(() => {
  useBackgroundStore.setState({ backgrounds: {} });
});

describe("旧分享背景", () => {
  it("同一个旧背景 ID 固定选图，同时保留 ID、模板和布局属性", () => {
    const markup = renderBackground("legacy-demo");
    expect(markup).toMatch(localPhoto);
    expect(markup).toContain('id="bg-id"');
    expect(markup).toContain('data-bg-id="legacy-demo"');
    expect(markup).toContain('data-template="linktree"');
    expect(markup).toContain('class="absolute object-cover"');
    expect(markup).not.toContain("Loading");

    useBackgroundStore.setState({ backgrounds: { linktree: "refresh-123" } });
    expect(renderBackground("legacy-demo")).toBe(markup);
    expect(renderBackground("legacy-demo", "contribute").match(localPhoto)?.[0])
      .toBe(markup.match(localPhoto)?.[0]);
  });

  it("可使用四张首页图片，换图后产生的 ID 可以在分享中还原", () => {
    const photos = ["alpine", "skyline", "temple", "signal"];
    const historicalPhotos = new Set(photos.map((_, index) =>
      renderBackground("legacy-" + index).match(localPhoto)?.[1]
    ));
    expect(historicalPhotos).toEqual(new Set(photos));

    for (const photo of photos) {
      const id = "legacy-wallpaper-" + photo;
      useBackgroundStore.setState({ backgrounds: { linktree: id } });
      expect(renderBackground()).toBe(renderBackground(id));
      expect(renderBackground(id).match(localPhoto)?.[1]).toBe(photo);
    }
  });

  it.each([
    "https://example.test/image.webp",
    'javascript:alert("ignored")',
    "/api/background/image/123",
    "旧的背景 ID🙂",
  ])("把 %s 作为普通标识符处理", (id) => {
    const markup = renderBackground(id);
    expect(markup).toMatch(localPhoto);
    expect(markup.match(/<img\b/g)).toHaveLength(1);
    expect(markup).not.toMatch(/src="(?:https?:|javascript:|\/api\/)/);
  });

  it("没有保存背景的分享按模板显示默认照片，与本机设置无关", () => {
    const markup = renderBackground(null);
    expect(markup).toMatch(localPhoto);
    useBackgroundStore.setState({ backgrounds: { linktree: "legacy-wallpaper-temple" } });
    expect(renderBackground(null)).toBe(markup);
    expect(renderBackground("")).toBe(markup);
  });
});
