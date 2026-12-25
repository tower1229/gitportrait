import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectSafeRasterImage,
  extractR2Key,
  formatPortraitImageUrl,
  normalizeSafeImageMimeType,
} from "@/shared/utils/image-url";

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

  it("rejects bare R2 keys with disallowed prefixes or path traversal segments", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(extractR2Key("wallpapers/manifest.json")).toBeNull();
    expect(extractR2Key("avatars/user.png")).toBeNull();
    expect(extractR2Key("ai-portraits/../secret.png")).toBeNull();
    expect(extractR2Key("images/./bg.webp")).toBeNull();
    expect(extractR2Key("ai-portraits\\u1\\p.png")).toBeNull();
    expect(warnSpy).toHaveBeenCalledTimes(5);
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

describe("normalizeSafeImageMimeType & detectSafeRasterImage", () => {
  it("accepts only safe raster MIME types", () => {
    expect(normalizeSafeImageMimeType("image/png")).toBe("image/png");
    expect(normalizeSafeImageMimeType("image/JPG; charset=utf-8")).toBe("image/jpeg");
    expect(normalizeSafeImageMimeType("IMAGE/WEBP")).toBe("image/webp");
    expect(normalizeSafeImageMimeType("image/svg+xml")).toBeNull();
    expect(normalizeSafeImageMimeType("text/html")).toBeNull();
    expect(normalizeSafeImageMimeType(undefined)).toBeNull();
  });

  it("detects PNG, JPEG, and WebP magic bytes and rejects SVG/HTML", () => {
    expect(
      detectSafeRasterImage(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
      )
    ).toEqual({ mimeType: "image/png", ext: "png" });
    expect(detectSafeRasterImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      mimeType: "image/jpeg",
      ext: "jpg",
    });
    expect(
      detectSafeRasterImage(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
      )
    ).toEqual({ mimeType: "image/webp", ext: "webp" });
    expect(
      detectSafeRasterImage(new TextEncoder().encode("<svg></svg>"))
    ).toBeNull();
  });
});
