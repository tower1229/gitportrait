import { isValidGitHubUsername } from "./github-login.ts";

export const DAY_MS = 86_400_000;
const BEIJING_OFFSET = 8 * 3_600_000;
export const ANNUAL_EXPIRED = "这份年度回顾已下线，新一季已开始。";
export const ANNUAL_UPCOMING = "这一季年度回顾还未开放。";

/** A season runs from December 1 (Beijing) until the next season opens. */
export function annualSeasonYear(now = Date.now()): number {
  const local = new Date(now + BEIJING_OFFSET);
  return local.getUTCFullYear() - Number(local.getUTCMonth() < 11);
}

export function annualRetiresAt(year: number) {
  return Date.UTC(year + 1, 11, 1) - BEIJING_OFFSET;
}

export function annualSeasonStatus(year: number, now = Date.now()) {
  const active = annualSeasonYear(now);
  if (year < active) return 410;
  if (year > active) return 404;
  return 200;
}

export function untilAnnualMidnight(now = Date.now()) {
  return DAY_MS - (now + BEIJING_OFFSET) % DAY_MS;
}

export function annualEntryYear(now = Date.now()): number | null {
  const month = new Date(now + BEIJING_OFFSET).getUTCMonth();
  return month === 11 || month === 0 ? annualSeasonYear(now) : null;
}

// Parsing is independent of season eligibility so a retired QR can explain its status.
export function parseAnnualYear(raw: string): number | null {
  const year = Number(raw);
  return /^\d{4}$/.test(raw) && year >= 2008 && year <= new Date().getUTCFullYear() ? year : null;
}

export function annualDate(year: number, dayIndex: number): string {
  return new Date(Date.UTC(year, 0, 1 + dayIndex)).toISOString().slice(0, 10);
}

export function annualPath(year: number, target: string) {
  return `/year/${year}/${target}`;
}

export interface AnnualRoute {
  year: number;
  target: string;
  create: boolean;
}

export function annualRoute(pathname: string): AnnualRoute | null {
  const match = /^\/year\/(\d{4})\/(@?)([a-z\d-]+)\/?$/i.exec(pathname);
  if (!match) return null;
  const [, rawYear, prefix, target] = match;
  const year = parseAnnualYear(rawYear);
  const create = prefix === "@";
  if (!year || !(create ? isValidGitHubUsername(target) : isAnnualId(target))) return null;
  return { year, target, create };
}

export function isAnnualId(id: string) {
  return /^[0-9a-f]{32}$/.test(id);
}

export interface AnnualRepository {
  name: string;
  created: string;
  language: string | null;
}

export interface NightSample {
  sampled: number;
  commits: number;
  nights: number;
}

/** Public, date-bounded data only. The array begins on January 1, even for new accounts. */
export interface AnnualSnapshot {
  version: 1;
  year: number;
  login: string;
  joined: string;
  contributions: number[];
  repositoryCount: number;
  repositories: AnnualRepository[];
  reviewed: number;
  /** Distinct PRs by creation month, present for the collaboration chapter. */
  reviewMonths?: number[];
  /** Optional aggregate. Old editions and unverified time zones never imply zero activity. */
  nightSample?: NightSample;
}

export interface AnnualEdition {
  id: string;
  snapshot: AnnualSnapshot;
}

export function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function isAnnualRepository(value: unknown, start: string, end: string): value is AnnualRepository {
  if (!value || typeof value !== "object") return false;
  const repo = value as Partial<AnnualRepository>;
  return typeof repo.name === "string" && /^[\w.-]{1,100}$/.test(repo.name) &&
    repo.name !== "." && repo.name !== ".." &&
    isCalendarDate(repo.created) && repo.created >= start && repo.created <= end &&
    (repo.language === null || (typeof repo.language === "string" && repo.language.length <= 80));
}

export function isAnnualSnapshot(value: unknown, year: number): value is AnnualSnapshot {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<AnnualSnapshot>;
  const { contributions, repositories, reviewMonths, nightSample } = s;
  if (s.version !== 1 || s.year !== year || typeof s.login !== "string" || !isValidGitHubUsername(s.login) ||
      !Array.isArray(contributions) || !contributions.length || contributions.length > 366 ||
      !contributions.every(isCount) || !isCount(s.reviewed) || !isCount(s.repositoryCount)) return false;
  const end = annualDate(year, contributions.length - 1);
  if (!end.startsWith(year + "-") || !isCalendarDate(s.joined) || s.joined > end) return false;
  if (reviewMonths !== undefined && (!Array.isArray(reviewMonths) || reviewMonths.length !== 12 ||
      !reviewMonths.every(isCount) || reviewMonths.reduce((a, b) => a + b, 0) !== s.reviewed)) return false;
  if (nightSample !== undefined && (!nightSample || !isCount(nightSample.sampled) ||
      !isCount(nightSample.commits) || !isCount(nightSample.nights) || !nightSample.nights ||
      nightSample.nights > contributions.length || nightSample.nights > nightSample.commits ||
      nightSample.commits > nightSample.sampled || nightSample.sampled > 180)) return false;
  return Array.isArray(repositories) && repositories.length <= Math.min(s.repositoryCount, 3) &&
    repositories.every(repo => isAnnualRepository(repo, year + "-01-01", end));
}
