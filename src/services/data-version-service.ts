/**
 * Data Version Service
 *
 * Manages GitHub data version labels and update history.
 *
 * Version Label Format: Data-YYYYMMDD-HHmm
 * Example: Data-20251218-2121
 */

import { drizzle } from "drizzle-orm/d1";
import { eq, desc } from "drizzle-orm";
import { contributeDatas, githubDataUpdateLogs, userQuotas } from "./db/schema";
import type { D1DatabaseLike } from "../shared/types/platform/bindings";

// =================================================================
// Types
// =================================================================

export type TriggerType = "auto" | "manual";
export type UpdateStatus = "success" | "failed";

export interface DataUpdateLogEntry {
  id: string;
  versionLabel: string;
  triggerType: TriggerType;
  status: UpdateStatus;
  errorMessage?: string | null;
  createdAt: number;
}

export interface DataVersionInfo {
  currentVersionLabel: string | null;
  lastUpdated: number | null;
  canRefresh: boolean;
  nextRefreshAt: number | null;
}

// =================================================================
// Constants
// =================================================================

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_HISTORY_LIMIT = 10;

// =================================================================
// Service Implementation
// =================================================================

export class DataVersionService {
  private readonly db: ReturnType<typeof drizzle>;

  constructor(d1: D1DatabaseLike) {
    this.db = drizzle(d1);
  }

  /**
   * Generate a version label for the current time
   * Format: Data-YYYYMMDD-HHmm
   */
  static generateVersionLabel(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `Data-${year}${month}${day}-${hours}${minutes}`;
  }

  /**
   * Update the version label for a user's contribute data
   */
  async updateVersionLabel(
    userId: string,
    versionLabel: string
  ): Promise<void> {
    await this.db
      .update(contributeDatas)
      .set({
        dataVersionLabel: versionLabel,
        lastUpdated: Date.now(),
      })
      .where(eq(contributeDatas.userId, userId));
  }

  /**
   * Get the current version label for a user
   */
  async getCurrentVersionLabel(userId: string): Promise<string | null> {
    const result = await this.db
      .select({
        dataVersionLabel: contributeDatas.dataVersionLabel,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, userId))
      .limit(1);

    return result[0]?.dataVersionLabel ?? null;
  }

  /**
   * Record a data update in the logs
   */
  async recordDataUpdate(
    userId: string,
    versionLabel: string,
    triggerType: TriggerType,
    status: UpdateStatus,
    errorMessage?: string
  ): Promise<void> {
    await this.db.insert(githubDataUpdateLogs).values({
      userId,
      versionLabel,
      triggerType,
      status,
      errorMessage: errorMessage || null,
      createdAt: Date.now(),
    });
  }

  /**
   * Get the update history for a user
   */
  async getUpdateHistory(
    userId: string,
    limit: number = DEFAULT_HISTORY_LIMIT
  ): Promise<DataUpdateLogEntry[]> {
    const logs = await this.db
      .select({
        id: githubDataUpdateLogs.id,
        versionLabel: githubDataUpdateLogs.versionLabel,
        triggerType: githubDataUpdateLogs.triggerType,
        status: githubDataUpdateLogs.status,
        errorMessage: githubDataUpdateLogs.errorMessage,
        createdAt: githubDataUpdateLogs.createdAt,
      })
      .from(githubDataUpdateLogs)
      .where(eq(githubDataUpdateLogs.userId, userId))
      .orderBy(desc(githubDataUpdateLogs.createdAt))
      .limit(limit);

    return logs as DataUpdateLogEntry[];
  }

  /**
   * Check if a Pro user can refresh data (once per day limit)
   */
  async checkRefreshQuota(
    userId: string,
    isPro: boolean
  ): Promise<{ canRefresh: boolean; nextRefreshAt: number | null }> {
    if (!isPro) {
      return { canRefresh: false, nextRefreshAt: null };
    }

    const quota = await this.db
      .select({
        dataRefreshLastAt: userQuotas.dataRefreshLastAt,
      })
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    const lastRefreshAt = quota[0]?.dataRefreshLastAt ?? null;

    if (!lastRefreshAt) {
      return { canRefresh: true, nextRefreshAt: null };
    }

    const now = Date.now();
    const nextRefreshAt = lastRefreshAt + ONE_DAY_MS;

    if (now >= nextRefreshAt) {
      return { canRefresh: true, nextRefreshAt: null };
    }

    return { canRefresh: false, nextRefreshAt };
  }

  /**
   * Record that a manual refresh was performed
   */
  async recordManualRefresh(userId: string): Promise<void> {
    const now = Date.now();

    // Check if quota record exists
    const existing = await this.db
      .select({ userId: userQuotas.userId })
      .from(userQuotas)
      .where(eq(userQuotas.userId, userId))
      .limit(1);

    if (existing.length === 0) {
      // Create quota record
      await this.db.insert(userQuotas).values({
        userId,
        imageGenUsed: 0,
        imageGenLifetimeUsed: 0,
        imageGenMonthlyUsed: 0,
        aiAnalysisLifetimeUsed: 0,
        aiAnalysisMonthlyUsed: 0,
        dataRefreshLastAt: now,
        updatedAt: now,
      });
    } else {
      // Update existing record
      await this.db
        .update(userQuotas)
        .set({
          dataRefreshLastAt: now,
          updatedAt: now,
        })
        .where(eq(userQuotas.userId, userId));
    }
  }

  /**
   * Get complete data version info for a user
   */
  async getDataVersionInfo(
    userId: string,
    isPro: boolean
  ): Promise<DataVersionInfo> {
    const [contributeData, refreshQuota] = await Promise.all([
      this.db
        .select({
          dataVersionLabel: contributeDatas.dataVersionLabel,
          lastUpdated: contributeDatas.lastUpdated,
        })
        .from(contributeDatas)
        .where(eq(contributeDatas.userId, userId))
        .limit(1),
      this.checkRefreshQuota(userId, isPro),
    ]);

    return {
      currentVersionLabel: contributeData[0]?.dataVersionLabel ?? null,
      lastUpdated: contributeData[0]?.lastUpdated ?? null,
      canRefresh: refreshQuota.canRefresh,
      nextRefreshAt: refreshQuota.nextRefreshAt,
    };
  }
}
