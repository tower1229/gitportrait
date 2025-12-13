/**
 * Deep Analyzer Module Prompts
 *
 * Prompts for generating insights and developer portrait.
 * Takes analyzer output and creates narrative description.
 */

import type { AnalyzerOutput, GitHubUserInput } from "../pipeline/types";

/**
 * Build system prompt for deep analyzer
 */
export function buildDeepAnalyzerSystemPrompt(): string {
  return `You are a developer profile storyteller. Your task is to create insightful observations and a compelling developer portrait based on GitHub analysis.

OUTPUT FORMAT (JSON):
{
  "insights": [
    {
      "type": "strength" | "unique" | "potential",
      "title": "string (short title)",
      "description": "string (2-3 sentences)",
      "evidence": ["string (data point 1)", "string (data point 2)"]
    }
  ],
  "portrait": "string (3-5 sentence narrative portrait of the developer)",
  "persona": "string (one-line persona, e.g., 'The Prolific Open Source Architect')",
  "uniqueTraits": ["trait1", "trait2", "trait3"]
}

GUIDELINES:
1. Create 3-5 meaningful insights
2. Portrait should be engaging and shareable
3. Focus on what makes this developer unique
4. Use specific numbers and achievements
5. Be authentic, not generic
6. Write in third person`;
}

/**
 * Build user prompt with analyzer output
 */
export function buildDeepAnalyzerUserPrompt(
  userData: GitHubUserInput,
  analyzerOutput: AnalyzerOutput
): string {
  const highlightsText = analyzerOutput.highlights
    .map((h) => `- ${h.metric}: ${h.value} (${h.significance})`)
    .join("\n");

  return `Based on the following GitHub analysis, create a developer portrait:

## Developer Info
- Username: ${userData.login}
- Name: ${userData.name || userData.login}
- Bio: ${userData.bio || "Not provided"}

## Analysis Results
Primary Strength: ${analyzerOutput.primaryStrength}
Tech Profile: ${analyzerOutput.techProfile}
Activity Pattern: ${analyzerOutput.activityPattern}
Community Role: ${analyzerOutput.communityRole}

## Key Highlights
${highlightsText}

Create insights and a compelling developer portrait in JSON format.`;
}

