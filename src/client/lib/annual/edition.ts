import { annualPath, isAnnualId, isAnnualSnapshot, type AnnualEdition, type AnnualRoute } from "@/shared/annual";

function matches(route: AnnualRoute, value: unknown): value is AnnualEdition {
  if (!value || typeof value !== "object") return false;
  const { id, snapshot } = value as Partial<AnnualEdition>;
  if (typeof id !== "string" || !isAnnualId(id) || !isAnnualSnapshot(snapshot, route.year)) return false;
  return route.create ? route.target.toLowerCase() === snapshot.login.toLowerCase() : id === route.target;
}

export function embeddedEdition(route: AnnualRoute, source?: string | null): AnnualEdition | null {
  if (route.create || !source) return null;
  try {
    const data: unknown = JSON.parse(source);
    return matches(route, data) ? data : null;
  } catch {
    return null;
  }
}

export class AnnualRequestError extends Error {}

export async function requestEdition(route: AnnualRoute, signal: AbortSignal): Promise<AnnualEdition> {
  const { year, target, create } = route;
  const response = await fetch("/api" + annualPath(year, target), {
    signal,
    credentials: "omit",
    ...(create ? { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" } : {}),
  });
  const data: unknown = await response.json();
  if (!response.ok && data && typeof data === "object" && "error" in data && typeof data.error === "string") {
    throw new AnnualRequestError(data.error);
  }
  if (!response.ok || !matches(route, data)) throw new Error("Invalid annual response");
  return data;
}
