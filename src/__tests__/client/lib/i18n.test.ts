import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("英文浏览器和本地旧偏好不会改变中文界面，也不会触发语言读写", async () => {
  const storage = { getItem: vi.fn(() => "en"), setItem: vi.fn() };
  const navigator = { language: "en-US", languages: ["en-US", "en"] };
  vi.stubGlobal("navigator", navigator);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { navigator, localStorage: storage });

  const { default: i18n } = await import("@/lib/i18n");
  expect(i18n.language).toBe("zh");
  expect(i18n.languages).toEqual(["zh"]);
  expect(i18n.hasResourceBundle("en", "translation")).toBe(false);
  expect(i18n.t("cinema.create")).toBe("生成海报");
  expect(i18n.t("cinema.create", { lng: "en" })).toBe("生成海报");
  expect(storage.getItem).not.toHaveBeenCalled();
  expect(storage.setItem).not.toHaveBeenCalled();
});
