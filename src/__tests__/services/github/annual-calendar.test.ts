import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPublicCalendar, parsePublicCalendar } from "@/services/github/annual-calendar";

const cells = `
<td data-date="2024-03-01" data-level="1" id="cell-3"></td>
<td data-date="2024-02-28" id="cell-1"></td>
<td id="cell-2" data-date="2024-02-29"></td>
<td id="padding" data-date="2024-03-02"></td>
<tool-tip for="cell-2">1,245 contributions on February 29th.</tool-tip>
<tool-tip for="padding">1 contribution on March 2nd.</tool-tip>
<tool-tip for="cell-3">No contributions on March 1st.</tool-tip>
<tool-tip for="cell-1">1 contribution on February 28th.</tool-tip>`;

afterEach(() => vi.unstubAllGlobals());

describe("public GitHub calendar", () => {
  it("joins by id, trims padding, and keeps leap day and explicit zeroes", () => {
    expect(parsePublicCalendar(cells, "2024-02-28", "2024-03-01")).toEqual([1, 1245, 0]);
  });

  it.each([
    cells.replace("1,245", "many"),
    cells.replace("1,245", "1,2"),
    cells.replace('for="cell-2"', 'for="cell-3"'),
    cells.replace('id="cell-1"', 'id="cell-2"'),
    cells.replace("2024-02-29", "2024-02-28"),
    cells.replace("1,245", "2147483648"),
  ])("rejects ambiguous or incomplete calendars", (body) => {
    expect(() => parsePublicCalendar(body, "2024-02-28", "2024-03-01")).toThrow("Invalid public");
  });

  it("bounds the streamed response without trusting Content-Length", async () => {
    vi.stubGlobal("fetch", async () => new Response(" ".repeat(768 * 1024) + cells));
    await expect(fetchPublicCalendar("example", "2024-02-28", "2024-03-01", new AbortController().signal))
      .rejects.toMatchObject({ code: "CALENDAR_INVALID" });
  });
});
