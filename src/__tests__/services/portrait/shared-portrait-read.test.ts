import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReadOnlyUserDataService,
  type CompleteUserResponse,
} from "@/services/user-data-service";

const readLink = vi.fn();
const readAnalysis = vi.fn();
const readPortrait = vi.fn();
vi.mock("drizzle-orm/d1", () => ({
  drizzle: () => ({
    select: () => ({
      from: () => ({
        where: () => ({
          get: readLink,
          orderBy: () => ({ limit: readAnalysis }),
          limit: readPortrait,
        }),
      }),
    }),
  }),
}));

function readSharedCard() {
  const service = createReadOnlyUserDataService({} as D1Database, undefined);
  vi.spyOn(service, "getUserCompleteData").mockResolvedValue({
    success: true,
    data: { userData: { login: "octocat" } } as CompleteUserResponse,
  });
  return service.getUserDataByShareToken("demo");
}

describe("stored portrait shares", () => {
  beforeEach(() => {
    readLink.mockResolvedValue({
      userId: "user-1",
      templateType: "ai-portrait",
      aiAnalysisId: "a1",
      aiPortraitId: "p1",
      expiresAt: Date.now() + 60_000,
    });
    readPortrait.mockResolvedValue([
      { id: "p1", imageUrl: "ai-portraits/user-1/p1.png", status: "done" },
    ]);
  });

  it("returns the saved result and public image URL without model configuration", async () => {
    const items = [{ name: "tech_stack_list", value: "[]" }];
    readAnalysis.mockResolvedValue([{
      status: "done",
      analyzerOutput: JSON.stringify(items),
      finalText: "Saved text",
    }]);
    expect(await readSharedCard()).toMatchObject({
      success: true,
      data: {
        analysisResult: { finalText: "Saved text", analyzerOutput: items },
        portraitResult: { id: "p1", imageUrl: "/api/ai/portrait/view/p1" },
      },
    });
  });

  it.each([
    { rows: [] },
    { rows: [{ status: "generating_gaze", finalText: "Unfinished" }] },
    { rows: [{ status: "done", finalText: "Broken", analyzerOutput: "{" }] },
  ])("preserves the image when the analysis is unavailable ($#)", async ({ rows }) => {
    readAnalysis.mockResolvedValue(rows);
    const { success, data } = await readSharedCard();
    expect(success).toBe(true);
    expect(data?.analysisResult).toBeUndefined();
    expect(data?.portraitResult?.imageUrl).toBe("/api/ai/portrait/view/p1");
  });

  it("does not fetch stored results for an expired share", async () => {
    readLink.mockResolvedValueOnce({ expiresAt: Date.now() - 1000 });
    expect((await readSharedCard()).success).toBe(false);
    expect(readAnalysis).not.toHaveBeenCalled();
    expect(readPortrait).not.toHaveBeenCalled();
  });
});
