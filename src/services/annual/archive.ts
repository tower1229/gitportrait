import { logWarn } from "@/api/utils/logger";
import { annualSeasonYear, isAnnualId, isAnnualSnapshot, type AnnualEdition, type AnnualSnapshot } from "@/shared/annual";
import type { Bindings } from "@/shared/types/bindings";
import { reserveAnnualQuery } from "../anti-abuse/guardrails";
import { acquireGenerationLock, type GenerationLock } from "../anti-abuse/generation-lock";
import { fetchAnnualSnapshot } from "../github/annual-snapshot";

type ArchiveBindings = Pick<Bindings, "DB" | "R2" | "KV" | "GITHUB_TOKENS">;

const ARCHIVE_ROOT = "annual/v1/";

function objectKey(year: number, id: string) {
  return `${ARCHIVE_ROOT}${year}/${id}.json`;
}

/** Daily maintenance. Never enumerate the live season or delete unknown keys. */
export async function cleanupRetiredEditions(bucket: R2Bucket) {
  const current = annualSeasonYear();
  const root = await bucket.list({ prefix: ARCHIVE_ROOT, delimiter: "/" });
  let deleted = 0;
  let pages = 0;
  for (const prefix of root.delimitedPrefixes) {
    const year = Number(prefix.slice(ARCHIVE_ROOT.length, -1));
    if (!Number.isInteger(year) || year < 2008 || year >= current || prefix !== ARCHIVE_ROOT + year + "/") continue;
    let cursor: string | undefined;
    do {
      const page = await bucket.list({ prefix, cursor, limit: 1000 });
      const keys = page.objects.map(object => object.key).filter(key => {
        const id = key.slice(prefix.length, -5);
        return isAnnualId(id) && key === objectKey(year, id);
      });
      if (keys.length) await bucket.delete(keys);
      deleted += keys.length;
      // Bound scheduled work. Remaining old objects are picked up on the next run.
      if (++pages >= 10) return deleted;
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
  }
  return deleted;
}

async function editionId(body: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function readEdition(bucket: R2Bucket, year: number, id: string): Promise<AnnualEdition | null> {
  if (!isAnnualId(id)) return null;
  const record = await bucket.get(objectKey(year, id));
  if (!record) return null;
  if (record.size > 16_384) throw new Error("Oversized annual snapshot");
  const body = await record.text();
  const snapshot: unknown = JSON.parse(body);
  if (!isAnnualSnapshot(snapshot, year) || await editionId(body) !== id) {
    throw new Error("Invalid annual snapshot");
  }
  return { id, snapshot };
}

async function saveEdition(bucket: R2Bucket, snapshot: AnnualSnapshot): Promise<AnnualEdition> {
  const body = JSON.stringify(snapshot);
  const id = await editionId(body);
  // Identical concurrent requests share the object. A later refresh must never replace a printed QR.
  const saved = await bucket.put(objectKey(snapshot.year, id), body, {
    httpMetadata: { contentType: "application/json" },
    onlyIf: new Headers({ "If-None-Match": "*" }),
  });
  if (saved) return { id, snapshot };
  const existing = await readEdition(bucket, snapshot.year, id);
  if (!existing) throw new Error("Missing annual snapshot after conditional write");
  return existing;
}

export class AnnualLimitError extends Error {}

async function cachedEdition(env: ArchiveBindings, index: string, login: string, year: number) {
  const cached = await env.KV.get(index).catch(() => {
    logWarn("annual.index.read_failed");
    return null;
  });
  if (!cached) return null;
  const edition = await readEdition(env.R2, year, cached);
  return edition?.snapshot.login.toLowerCase() === login.toLowerCase() ? edition : null;
}

// Replace the lease with a short-lived result pointer. This bridges KV propagation across
// Workers, and a timed-out producer cannot publish over a newer lease.
const READY = "ready:";
async function publish(db: D1Database, lock: GenerationLock, id: string) {
  const now = Date.now();
  const saved = await db.prepare(`
    UPDATE ai_generation_locks SET token = ?, expires_at = ?
    WHERE resource = ? AND token = ? AND expires_at > ?
    RETURNING resource
  `).bind(READY + id, now + 120_000, lock.resource, lock.token, now).first();
  if (!saved) throw new Error("Annual generation lease expired");
}

async function waitForEdition(env: ArchiveBindings, index: string, login: string, year: number) {
  // Stay inside the browser's 20s timeout and never reissue the producer's GitHub calls.
  for (const delay of [0, 100, 250, 500, 1000, 2000, 3000, 4000, 5000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const row = await env.DB.prepare("SELECT token FROM ai_generation_locks WHERE resource = ? AND expires_at > ?")
      .bind(index, Date.now()).first<{ token: string }>();
    if (!row) break;
    if (!row.token.startsWith(READY)) continue;
    const edition = await readEdition(env.R2, year, row.token.slice(READY.length));
    if (edition?.snapshot.login.toLowerCase() === login.toLowerCase()) return edition;
    break;
  }
  throw new Error("Annual generation did not complete");
}

export async function createEdition(env: ArchiveBindings, login: string, year: number, ip: string) {
  const today = new Date().toISOString().slice(0, 10);
  const complete = today > `${year}-12-31`;
  const cutoff = complete ? `${year}-12-31` : today;
  const index = `annual:v3:${login.toLowerCase()}:${cutoff}:${complete ? "full" : "live"}`;
  const cached = await cachedEdition(env, index, login, year);
  if (cached) return cached;

  const lock = await acquireGenerationLock(env.DB, index, 30_000);
  if (!lock) return waitForEdition(env, index, login, year);
  let edition: AnnualEdition;
  try {
    const current = await cachedEdition(env, index, login, year);
    if (current) {
      await publish(env.DB, lock, current.id);
      return current;
    }
    if (!await reserveAnnualQuery(env, ip)) throw new AnnualLimitError();
    const snapshot = await fetchAnnualSnapshot(env, login, year, cutoff);
    edition = await saveEdition(env.R2, snapshot);
    await publish(env.DB, lock, edition.id);
  } catch (error) {
    await lock.release();
    throw error;
  }
  try {
    await env.KV.put(index, edition.id, { expirationTtl: complete ? 86_400 : 6 * 3600 });
  } catch {
    logWarn("annual.index.write_failed");
  }
  return edition;
}
