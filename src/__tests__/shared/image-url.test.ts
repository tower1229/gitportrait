import { afterEach, describe, expect, it, vi } from "vitest";
import { extractR2Key, formatPortraitImageUrl } from "@/shared/utils/image-url";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("extractR2Key", () => {
  it("strips surrounding single or double quotes and whitespace", () => {
    expect(extractR2Key('  "ai-portraits/u1/2026/p.png"  ')).toBe(
      "ai-portraits/u1/2026/p.png"
    );
    expect(extractR2Key(" 'images/bg/alpine.webp' ")).toBe("images/bg/alpine.webp");
    expect(
      extractR2Key('"https://pub-123.r2.dev/ai-portraits/u1/portrait.png"')
    ).toBe("ai-portraits/u1/portrait.png");
    expect(
      extractR2Key("'https://pub-123.r2.dev/images/wallpaper.jpg'")
    ).toBe("images/wallpaper.jpg");
  });

  it("passes bare R2 keys through as-is", () => {
    expect(extractR2Key("ai-portraits/user123/2026/12/portrait.png")).toBe(
      "ai-portraits/user123/2026/12/portrait.png"
    );
    expect(extractR2Key("images/hero/skyline.webp")).toBe("images/hero/skyline.webp");
  });

  it("extracts ai-portraits/ and images/ keys from full URLs", () => {
    expect(
      extractR2Key("https://pub-abc.r2.dev/ai-portraits/user123/2026/p.png?v=1")
    ).toBe("ai-portraits/user123/2026/p.png");
    expect(
      extractR2Key("https://cdn.example.com/images/backgrounds/temple.webp")
    ).toBe("images/backgrounds/temple.webp");
  });

  it("returns null for full URLs with disallowed path prefixes", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(extractR2Key("https://pub-abc.r2.dev/avatars/user.png")).toBeNull();
    expect(extractR2Key("https://pub-abc.r2.dev/")).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(2);
  });

  it("returns null for malformed URLs", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(extractR2Key("https://[invalid-host/ai-portraits/p.png")).toBeNull();
    expect(extractR2Key("://missing-scheme/images/bg.png")).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });
});

describe("formatPortraitImageUrl", () => {
  it("returns undefined for null or empty string", () => {
    expect(formatPortraitImageUrl(null, "portrait-1")).toBeUndefined();
    expect(formatPortraitImageUrl("", "portrait-1")).toBeUndefined();
  });

  it("returns /api/... proxy URLs unchanged", () => {
    expect(
      formatPortraitImageUrl("/api/ai/portrait/view/existing-id", "portrait-1")
    ).toBe("/api/ai/portrait/view/existing-id");
  });

  it("converts R2 keys and full URLs to /api/ai/portrait/view/:id", () => {
    expect(
      formatPortraitImageUrl("ai-portraits/user123/portrait.png", "p-42")
    ).toBe("/api/ai/portrait/view/p-42");
    expect(
      formatPortraitImageUrl(
        "https://pub-abc.r2.dev/ai-portraits/user123/portrait.png",
        "p-99"
      )
    ).toBe("/api/ai/portrait/view/p-99");
  });
});
