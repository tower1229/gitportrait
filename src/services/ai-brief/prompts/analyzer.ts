/**
 * Analyzer Module Prompts
 *
 * Prompts for structured analysis of GitHub user data.
 * Extracts key highlights and patterns from contribution data.
 */

import type { GitHubUserInput, MultiDimensionScoreInput } from "../pipeline/types";

/**
 * Build system prompt for analyzer
 */
export function buildAnalyzerSystemPrompt(): string {
  return `You are a GitHub profile analyst. Your task is to analyze GitHub user statistics and identify key highlights and patterns.

OUTPUT FORMAT (JSON):
{
  "highlights": [
    { "metric": "string", "value": number, "significance": "string" }
  ],
  "primaryStrength": "string (one of: code_architect, community_builder, open_source_pioneer, innovation_explorer)",
  "techProfile": "string (brief tech profile description)",
  "activityPattern": "string (describe activity patterns)",
  "communityRole": "string (describe role in community)"
}

ANALYSIS GUIDELINES:
1. Identify 3-5 most significant metrics
2. Determine primary strength based on dimension scores
3. Create concise, insightful descriptions
4. Focus on unique and standout characteristics
5. Be specific with numbers and percentages`;
}

/**
 * Build user prompt with GitHub data
 */
export function buildAnalyzerUserPrompt(
  userData: GitHubUserInput,
  scores: MultiDimensionScoreInput
): string {
  const accountAge = Math.floor(
    (Date.now() - userData.userCreatedAt) / (1000 * 60 * 60 * 24 * 365)
  );

  const languageInfo = userData.languageStats
    ? Object.entries(userData.languageStats)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([lang, pct]) => `${lang}: ${pct}%`)
        .join(", ")
    : "Not available";

  return `Analyze this GitHub profile:

## Basic Info
- Username: ${userData.login}
- Name: ${userData.name || "Not set"}
- Bio: ${userData.bio || "Not set"}
- Location: ${userData.location || "Not set"}
- Account Age: ${accountAge} years

## Contribution Stats
- Total Commits: ${userData.commits.toLocaleString()}
- Pull Requests: ${userData.pullRequests.toLocaleString()}
- Issues: ${userData.issues.toLocaleString()}
- Code Reviews: ${userData.reviews.toLocaleString()}

## Repository Stats
- Public Repos: ${userData.publicRepos}
- Contributed Repos: ${userData.contributedRepos}
- Total Stars: ${userData.totalStars.toLocaleString()}
- Total Forks: ${userData.totalForks.toLocaleString()}

## Social Stats
- Followers: ${userData.followers.toLocaleString()}
- Following: ${userData.following.toLocaleString()}

## Tech Stack
- Top Languages: ${languageInfo}

## Dimension Scores
- Code Architect: ${scores.codeArchitect.score} (${scores.codeArchitect.percentage}%)
- Community Builder: ${scores.communityBuilder.score} (${scores.communityBuilder.percentage}%)
- Open Source Pioneer: ${scores.openSourcePioneer.score} (${scores.openSourcePioneer.percentage}%)
- Innovation Explorer: ${scores.innovationExplorer.score} (${scores.innovationExplorer.percentage}%)

Provide your analysis in JSON format.`;
}

