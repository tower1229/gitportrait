import type { SoulPortraitResult } from "@/shared/types/profile";
import { analyzeGraphQLProfile } from "@/services/github/profile-analyzer";

export const profile = analyzeGraphQLProfile(
  {
    login: "sample",
    name: "测试用户",
    avatarUrl: "/avatar",
    bio: null,
    company: null,
    location: null,
    websiteUrl: null,
    createdAt: "2015-05-01T00:00:00Z",
    followers: { totalCount: 10 },
    following: { totalCount: 2 },
    repositories: { totalCount: 0, nodes: [] },
    repositoriesContributedTo: { totalCount: 0 },
    contributionsCollection: {
      contributionYears: [],
      totalCommitContributions: 0,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      contributionCalendar: { totalContributions: 0, weeks: [] },
    },
  },
  null,
  [],
  { includesPrivate: true, yearsPartial: true, nowMs: Date.UTC(2024, 0, 1) },
);
export const metrics = profile.defaultPrideKeys;

export const legacySoul: SoulPortraitResult = {
  username: "sample",
  locale: "zh",
  movieWork: "片名",
  movieRole: "角色名",
  roleReason: "对应理由",
  archetypeTitle: "守望者",
  tagline: "漫长的句子".repeat(20),
  traits: [1, 2, 3].map((n) => ({ label: "特质" + n, evidence: "证据" + n })),
  gazeParagraph: "全文",
  palette: "noir",
  generatedAt: 0,
  model: "test",
};
