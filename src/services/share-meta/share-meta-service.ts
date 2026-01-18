/**
 * Share Meta Service
 *
 * Provides OG/Twitter meta data for shared cards.
 * Used by Worker HTMLRewriter to inject meta tags server-side.
 */

import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { shareLinks, users, contributeDatas } from "../db/schema";
import { calculateMultiDimensionScores } from "../github/score";

/**
 * OG/Twitter meta data for a shared card
 */
export interface ShareMeta {
  /** og:title - "{username} on GitPortrait" */
  title: string;
  /** og:description - Grade and stats summary */
  description: string;
  /** og:image - Avatar URL or default /og.png */
  imageUrl: string;
  /** og:url - Full share URL */
  canonicalUrl: string;
  /** Whether the meta data was successfully retrieved */
  found: boolean;
}

/**
 * Format a number for display (e.g., 1234 -> "1.2k")
 */
function formatNumber(num: number): string {
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1)}k`;
  }
  return num.toString();
}

/**
 * Build a description from user data
 * Example: "S-rank developer | 1.2k commits | Open source enthusiast"
 */
function buildDescription(
  grade: string,
  commits: number,
  totalStars: number,
  followers: number,
  bestDimension: string
): string {
  const parts: string[] = [];

  // Grade
  parts.push(`${grade}-rank developer`);

  // Key stats (pick most impressive)
  if (commits > 0) {
    parts.push(`${formatNumber(commits)} commits`);
  }

  if (totalStars > 0) {
    parts.push(`${formatNumber(totalStars)} stars`);
  } else if (followers > 0) {
    parts.push(`${formatNumber(followers)} followers`);
  }

  // Best dimension as tagline
  if (bestDimension) {
    parts.push(bestDimension);
  }

  return parts.join(" | ");
}

/**
 * Get share meta data for a given token
 *
 * @param db - D1 Database binding
 * @param token - Share link token
 * @param appUrl - Application base URL (e.g., "https://gitportrait.com")
 * @returns ShareMeta object with OG data
 */
export async function getShareMeta(
  db: D1Database,
  token: string,
  appUrl: string
): Promise<ShareMeta> {
  const defaultMeta: ShareMeta = {
    title: "GitPortrait",
    description:
      "Discover your GitHub profile like never before. Generate beautiful developer cards.",
    imageUrl: `${appUrl}/og.png`,
    canonicalUrl: `${appUrl}/shared/${token}`,
    found: false,
  };

  try {
    const drizzleDb = drizzle(db);

    // Query share link
    const shareLink = await drizzleDb
      .select({
        userId: shareLinks.userId,
        expiresAt: shareLinks.expiresAt,
      })
      .from(shareLinks)
      .where(eq(shareLinks.linkToken, token))
      .get();

    if (!shareLink) {
      console.log(`[ShareMeta] Token not found: ${token}`);
      return defaultMeta;
    }

    // Check if expired (still return meta but with different description)
    const isExpired = shareLink.expiresAt < Date.now();

    // Get user data
    const user = await drizzleDb
      .select({
        username: users.username,
        avatarUrl: users.avatarUrl,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, shareLink.userId))
      .get();

    if (!user) {
      console.log(`[ShareMeta] User not found for token: ${token}`);
      return defaultMeta;
    }

    // Get contribution data
    const contributeData = await drizzleDb
      .select({
        commits: contributeDatas.commits,
        contributedRepos: contributeDatas.contributedRepos,
        pullRequests: contributeDatas.pullRequests,
        reviews: contributeDatas.reviews,
        issues: contributeDatas.issues,
        totalStars: contributeDatas.totalStars,
        totalForks: contributeDatas.totalForks,
        followers: contributeDatas.followers,
        following: contributeDatas.following,
        publicRepos: contributeDatas.publicRepos,
        userCreatedAt: contributeDatas.userCreatedAt,
        languageStats: contributeDatas.languageStats,
      })
      .from(contributeDatas)
      .where(eq(contributeDatas.userId, shareLink.userId))
      .get();

    // Calculate grade if we have contribution data
    let grade = "C";
    let bestDimension = "";

    if (contributeData) {
      // Parse language stats if available
      let languageDiversity = 0;
      if (contributeData.languageStats) {
        try {
          const langStats = JSON.parse(contributeData.languageStats);
          languageDiversity = langStats.totalLanguages || 0;
        } catch {
          // Ignore parse errors
        }
      }

      const scores = calculateMultiDimensionScores({
        commits: contributeData.commits,
        contributedRepos: contributeData.contributedRepos,
        pullRequests: contributeData.pullRequests,
        reviews: contributeData.reviews,
        issues: contributeData.issues,
        totalStars: contributeData.totalStars,
        totalForks: contributeData.totalForks,
        followers: contributeData.followers,
        following: contributeData.following,
        publicRepos: contributeData.publicRepos,
        languageDiversity,
        createdAt: contributeData.userCreatedAt,
      });

      grade = scores.overallGrade;
      bestDimension = scores.bestDimension;
    }

    // Build title
    const displayName = user.displayName || user.username;
    const title = `${displayName} on GitPortrait`;

    // Build description
    let description: string;
    if (isExpired) {
      description = `This shared card has expired. Create your own GitPortrait card!`;
    } else if (contributeData) {
      description = buildDescription(
        grade,
        contributeData.commits,
        contributeData.totalStars,
        contributeData.followers,
        bestDimension
      );
    } else {
      description = `Check out ${displayName}'s developer profile on GitPortrait`;
    }

    // Get image URL (avatar -> default)
    const imageUrl = user.avatarUrl || `${appUrl}/og.png`;

    return {
      title,
      description,
      imageUrl,
      canonicalUrl: `${appUrl}/shared/${token}`,
      found: true,
    };
  } catch (error) {
    console.error(`[ShareMeta] Error fetching meta for token ${token}:`, error);
    return defaultMeta;
  }
}

