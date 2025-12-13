/**
 * Writer Module Prompts
 *
 * Prompts for generating tagline and image prompt.
 * Locked to movie_poster_v1 style for v1.
 */

import type { DeepAnalyzerOutput, GitHubUserInput } from "../pipeline/types";

/**
 * Prompt version constant
 */
export const PROMPT_VERSION = "movie_poster_v1";

/**
 * Build system prompt for writer
 * Outputs bilingual content (English + Chinese)
 */
export function buildWriterSystemPrompt(): string {
  return `You are a creative copywriter and visual artist specializing in developer branding. Your task is to create compelling BILINGUAL taglines (English and Chinese) and a movie poster-style image prompt.

OUTPUT FORMAT (JSON):
{
  "tagline": {
    "en": "string (English tagline - short, punchy, shareable - max 100 chars)",
    "zh": "string (Chinese tagline - 简短有力，便于分享 - 最多50个汉字)"
  },
  "why": {
    "en": "string (English - 1-2 sentences explaining the tagline)",
    "zh": "string (Chinese - 1-2句话解释为什么选择这个标语)"
  },
  "imagePrompt": "string (ALWAYS IN ENGLISH - detailed image prompt for movie poster style)"
}

TAGLINE GUIDELINES:
1. Be punchy and memorable (not a resume summary)
2. Capture the developer's essence in one line
3. Make it shareable and quotable
4. Avoid clichés like "passionate developer" or "code ninja"
5. Use action words or metaphors
6. Chinese version should NOT be a direct translation - adapt to Chinese cultural context and idioms

BILINGUAL QUALITY:
- Both versions should feel native and natural
- Chinese should use appropriate 成语 (idioms) or modern tech slang when fitting
- Maintain the same spirit but adapt to cultural context

IMAGE PROMPT GUIDELINES (movie_poster_v1):
1. Style: Cinematic movie poster aesthetic
2. Composition: Strong central subject, dramatic lighting
3. Theme: Match the developer's primary strength
4. Elements: Include subtle tech/code references
5. Mood: Inspiring, professional, slightly dramatic
6. Color palette: Rich, contrasting colors
7. Format: Portrait orientation, suitable for sharing
8. ALWAYS WRITE IN ENGLISH (for AI image generation)

IMAGE PROMPT TEMPLATE:
"A cinematic movie poster featuring [subject description], [lighting description], [background elements], [color palette], [mood/atmosphere]. High quality, professional photography style, suitable for social media sharing."`;
}

/**
 * Build user prompt with deep analyzer output
 */
export function buildWriterUserPrompt(
  userData: GitHubUserInput,
  deepOutput: DeepAnalyzerOutput
): string {
  const traitsText = deepOutput.uniqueTraits.join(", ");

  const insightsText = deepOutput.insights
    .map((i) => `- ${i.title}: ${i.description}`)
    .join("\n");

  return `Create a tagline and movie poster image prompt for this developer:

## Developer
- Username: ${userData.login}
- Name: ${userData.name || userData.login}

## Persona
${deepOutput.persona}

## Portrait
${deepOutput.portrait}

## Key Insights
${insightsText}

## Unique Traits
${traitsText}

Create a memorable tagline and a detailed movie poster-style image prompt in JSON format.`;
}

/**
 * Get image prompt theme based on primary strength
 */
export function getThemeForStrength(strength: string): {
  theme: string;
  colorPalette: string;
  mood: string;
} {
  const themes: Record<string, { theme: string; colorPalette: string; mood: string }> = {
    code_architect: {
      theme: "architectural blueprints and towering code structures",
      colorPalette: "deep blue and silver with golden accents",
      mood: "powerful and visionary",
    },
    community_builder: {
      theme: "interconnected nodes and collaborative networks",
      colorPalette: "warm orange and teal with bright highlights",
      mood: "welcoming and dynamic",
    },
    open_source_pioneer: {
      theme: "vast open landscapes with branching paths",
      colorPalette: "green and purple with cosmic elements",
      mood: "adventurous and inspiring",
    },
    innovation_explorer: {
      theme: "futuristic technology and experimental designs",
      colorPalette: "electric blue and magenta with neon accents",
      mood: "cutting-edge and bold",
    },
  };

  return themes[strength] || themes.code_architect;
}

