import { describe, it, expect } from "vitest";
import { buildTimeStatsFetchMessage } from "@/services/github/time-stats-messages";

describe("buildTimeStatsFetchMessage", () => {
  it("returns success message when aggregate is ready", () => {
    expect(
      buildTimeStatsFetchMessage(
        {
          actionTaken: "new",
          timeStatsFetchStatus: "completed",
        },
        "ready"
      )
    ).toBe("时间统计获取成功");
  });

  it("returns partial message when aggregate is partial", () => {
    expect(
      buildTimeStatsFetchMessage(
        {
          actionTaken: "new",
          timeStatsFetchStatus: "completed",
        },
        "partial"
      )
    ).toBe("时间统计已获取，部分仓库仍在等待 GitHub 统计完成");
  });
});
