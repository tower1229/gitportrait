import { describe, expect, it, vi, beforeEach } from "vitest";

const { selectWhere } = vi.hoisted(() => ({
  selectWhere: vi.fn(),
}));

vi.mock("drizzle-orm/d1", () => ({
  drizzle: vi.fn(() => ({
    select: () => ({
      from: () => ({
        where: selectWhere,
      }),
    }),
  })),
}));

import {
  cleanupOrphanedPortraitImages,
  extractPortraitIdFromObject,
} from "@/services/portrait/portrait-image-cleanup";
import type { R2BucketLike } from "@/shared/types/bindings";

describe("portrait-image-cleanup", () => {
  const validId1 = "11111111-1111-4111-8111-111111111111";
  const validId2 = "22222222-2222-4222-8222-222222222222";
  const validId3 = "33333333-3333-4333-8333-333333333333";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("extracts portraitId from Lean v4 3-segment keys, legacy 5-segment keys, and customMetadata", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      extractPortraitIdFromObject({
        key: `ai-portraits/user-1/${validId1}.png`,
      })
    ).toBe(validId1);

    expect(
      extractPortraitIdFromObject({
        key: `ai-portraits/user-1/2026/05/${validId2}.jpg`,
      })
    ).toBe(validId2);

    expect(
      extractPortraitIdFromObject({
        key: "ai-portraits/custom/path.png",
        portraitId: validId3,
      })
    ).toBe(validId3);

    expect(
      extractPortraitIdFromObject({
        key: "ai-portraits/user-1/not-a-uuid.png",
      })
    ).toBeNull();

    expect(
      extractPortraitIdFromObject({
        key: `ai-portraits/user-1/extra/nested/too/deep/${validId1}.png`,
      })
    ).toBeNull();
    warnSpy.mockRestore();
  });

  it("recovers old failed uploads but preserves archived references and recent uploads", async () => {
    const old = new Date(Date.now() - 2 * 86_400_000);
    const ids = [validId1, validId2, validId3];
    const objects = ids.map((id, i) => ({
      key: `ai-portraits/user-1/${id}.png`, size: 100, uploaded: i === 2 ? new Date() : old,
    }));
    const remove = vi.fn();
    const r2 = { list: async () => ({ objects, truncated: false }), delete: remove } as unknown as R2BucketLike;
    selectWhere.mockResolvedValue([
      { id: validId1, status: "archived", imageUrl: objects[0].key },
      { id: validId2, status: "failed", imageUrl: null },
    ]);
    await cleanupOrphanedPortraitImages({} as never, r2);
    expect(remove).toHaveBeenCalledExactlyOnceWith([objects[1].key]);
  });

  it("deletes orphaned files across both 3-segment and 5-segment paths while preserving existing DB records", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 11, 26));
    const deleteMock = vi.fn().mockResolvedValue(undefined);
    const listMock = vi.fn().mockResolvedValue({
      objects: [
        {
          key: `ai-portraits/user-1/${validId1}.png`,
          size: 1024,
          uploaded: new Date("2026-12-20T00:00:00Z"),
        },
        {
          key: `ai-portraits/user-1/${validId2}.png`,
          size: 2048,
          uploaded: new Date("2026-12-21T00:00:00Z"),
        },
        {
          key: `ai-portraits/user-2/2025/12/${validId3}.jpg`,
          size: 4096,
          uploaded: new Date("2025-12-21T00:00:00Z"),
        },
        {
          key: "ai-portraits/user-2/non-uuid.png",
          size: 512,
          uploaded: new Date("2025-12-21T00:00:00Z"),
        },
      ],
      truncated: false,
    });

    // validId1 exists in DB; validId2 (3-segment) and validId3 (5-segment) are orphaned
    selectWhere.mockResolvedValue([{ id: validId1 }]);

    const mockR2 = {
      list: listMock,
      delete: deleteMock,
    } as unknown as R2BucketLike;

    const result = await cleanupOrphanedPortraitImages({} as never, mockR2);

    clock.mockRestore();
    expect(result.scanned).toBe(4);
    expect(result.orphaned).toBe(2);
    expect(result.deleted).toBe(2);
    expect(result.failed).toBe(0);
    expect(result.freedSpace).toBe(2048 + 4096);
    expect(deleteMock).toHaveBeenCalledTimes(1);
    expect(deleteMock).toHaveBeenCalledWith([
      `ai-portraits/user-1/${validId2}.png`,
      `ai-portraits/user-2/2025/12/${validId3}.jpg`,
    ]);
    warnSpy.mockRestore();
  });
});
