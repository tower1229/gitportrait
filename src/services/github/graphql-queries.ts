export interface RawGraphQLRepo {
  name: string;
  description: string | null;
  url?: string;
  stargazerCount: number;
  forkCount: number;
  createdAt: string;
  pushedAt: string;
  isArchived?: boolean;
  primaryLanguage: { name: string; color?: string | null } | null;
  languages?: {
    edges: Array<{
      size: number;
      node: { name: string; color?: string | null };
    }>;
  };
  repositoryTopics?: {
    nodes: Array<{ topic: { name: string } }>;
  };
}

export interface RawGraphQLYearCollection {
  totalCommitContributions: number;
  totalPullRequestContributions: number;
  totalIssueContributions: number;
  totalPullRequestReviewContributions: number;
  restrictedContributionsCount?: number;
  contributionCalendar: {
    totalContributions: number;
  };
}

export interface RawGraphQLPrimaryUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  bio: string | null;
  company: string | null;
  location: string | null;
  websiteUrl: string | null;
  createdAt: string;
  followers: { totalCount: number };
  following: { totalCount: number };
  repositories: {
    totalCount: number;
    nodes: RawGraphQLRepo[];
  };
  recentRepos?: {
    nodes: RawGraphQLRepo[];
  };
  pinnedItems?: {
    nodes: Array<RawGraphQLRepo | null>;
  };
  repositoriesContributedTo: { totalCount: number };
  contributionsCollection: {
    contributionYears: number[];
    totalCommitContributions: number;
    totalPullRequestContributions: number;
    totalIssueContributions: number;
    totalPullRequestReviewContributions: number;
    restrictedContributionsCount?: number;
    contributionCalendar: {
      totalContributions: number;
      weeks: Array<{
        contributionDays: Array<{
          date: string;
          weekday: number;
          contributionCount: number;
        }>;
      }>;
    };
  };
}

export const QUERY_PRIMARY = `
query($login: String!) {
  user(login: $login) {
    login
    name
    avatarUrl
    bio
    company
    location
    websiteUrl
    createdAt
    followers { totalCount }
    following { totalCount }
    repositories(
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      first: 30
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        description
        url
        stargazerCount
        forkCount
        createdAt
        pushedAt
        isArchived
        primaryLanguage { name color }
        languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node { name color }
          }
        }
        repositoryTopics(first: 6) {
          nodes { topic { name } }
        }
      }
    }
    recentRepos: repositories(
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      first: 8
      orderBy: { field: PUSHED_AT, direction: DESC }
    ) {
      nodes {
        name
        description
        url
        stargazerCount
        forkCount
        createdAt
        pushedAt
        primaryLanguage { name color }
        repositoryTopics(first: 4) {
          nodes { topic { name } }
        }
      }
    }
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name
          description
          url
          stargazerCount
          forkCount
          createdAt
          pushedAt
          primaryLanguage { name color }
          repositoryTopics(first: 4) {
            nodes { topic { name } }
          }
        }
      }
    }
    repositoriesContributedTo(
      first: 1
      includeUserRepositories: true
      contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, PULL_REQUEST_REVIEW]
    ) {
      totalCount
    }
    contributionsCollection {
      contributionYears
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            weekday
            contributionCount
          }
        }
      }
    }
  }
  rateLimit {
    cost
    remaining
    resetAt
  }
}
`;

export function buildYearsQuery(years: number[]): string {
  const fields = years
    .map(
      (y) => `
    y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar { totalContributions }
    }`
    )
    .join("\n");

  return `
query($login: String!) {
  user(login: $login) {
    ${fields}
  }
  rateLimit {
    cost
    remaining
    resetAt
  }
}
`;
}
