import { DAY_MS, isCount } from "@/shared/annual";
import { GitHubUpstreamError, ProfileNotFoundError } from "./graphql-client";

const MAX_CALENDAR_BYTES = 768 * 1024;

function invalidCalendar() {
  return new GitHubUpstreamError("Invalid public contribution calendar", 502, "CALENDAR_INVALID");
}

async function calendarMarkup(response: Response) {
  if (!response.body) throw invalidCalendar();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let html = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return html + decoder.decode();
      bytes += value.byteLength;
      if (bytes > MAX_CALENDAR_BYTES) {
        await reader.cancel();
        throw invalidCalendar();
      }
      html += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

// The public grid is ordered by weekday. Join tooltips by cell ID, never by position
// or colour intensity. A markup change must not be archived as a year of zeroes.
export function parsePublicCalendar(html: string, from: string, to: string): number[] {
  const start = Date.parse(from);
  const length = (Date.parse(to) - start) / DAY_MS + 1;
  const counts = Array<number>(length).fill(-1);
  const indexes = new Map<string, number>();
  for (const [tag] of html.matchAll(/<td\b[^>]*>/gi)) {
    const date = tag.match(/\bdata-date="(\d{4}-\d\d-\d\d)"/)?.[1];
    const id = tag.match(/\sid="([^"]+)"/)?.[1];
    if (!date || !id || date < from || date > to) continue;
    const index = (Date.parse(date) - start) / DAY_MS;
    if (!isCount(index) || index >= length || indexes.has(id)) throw invalidCalendar();
    indexes.set(id, index);
  }
  for (const [tag, label] of html.matchAll(/<tool-tip\b[^>]*>([^<]*)</gi)) {
    const id = tag.match(/\sfor="([^"]+)"/)?.[1];
    const index = id ? indexes.get(id) : undefined;
    if (index === undefined) continue;
    const raw = label.trim().match(/^(No|\d{1,3}(?:,\d{3})+|\d+) contributions?\b/i)?.[1];
    const count = raw?.toLowerCase() === "no" ? 0 : Number(raw?.replaceAll(",", ""));
    if (!isCount(count) || counts[index] !== -1) throw invalidCalendar();
    counts[index] = count;
  }
  if (counts.includes(-1)) throw invalidCalendar();
  return counts;
}

/** Never send even a service PAT here. It may see more activity than an anonymous visitor. */
export async function fetchPublicCalendar(login: string, from: string, to: string, signal: AbortSignal) {
  const url = new URL(`https://github.com/users/${login}/contributions`);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  try {
    const response = await fetch(url, {
      headers: { Accept: "text/html", "Accept-Language": "en-US", "User-Agent": "GitPortrait" },
      // The project's Workers compatibility date supports manual redirects. Reject non-2xx below.
      redirect: "manual",
      signal,
    });
    if (response.status === 404) throw new ProfileNotFoundError(login);
    if (!response.ok) throw new GitHubUpstreamError("Calendar unavailable", response.status, "CALENDAR_HTTP");
    return parsePublicCalendar(await calendarMarkup(response), from, to);
  } catch (error) {
    if (error instanceof ProfileNotFoundError || error instanceof GitHubUpstreamError) throw error;
    throw new GitHubUpstreamError("Calendar unavailable", signal.aborted ? 504 : 502, "CALENDAR_NETWORK");
  }
}
