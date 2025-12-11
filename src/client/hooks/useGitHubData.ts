import useSWR from "swr";

interface GitHubData {
  login: string;
  name: string;
  avatarUrl: string;
  bio: string;
  publicRepos: number;
  followers: number;
  following: number;
  totalStars: number;
  contributionScore: number;
  commits: number;
  pullRequests: number;
  issues: number;
  reviews: number;
  languageStats: Record<string, number>;
}

const fetcher = async (url: string) => {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const error = new Error("An error occurred while fetching the data.");
    throw error;
  }
  return res.json();
};

export function useGitHubData() {
  const { data, error, isLoading, mutate } = useSWR<GitHubData>(
    "/api/github/data",
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    }
  );

  return {
    data,
    isLoading,
    error,
    refresh: () => mutate(),
  };
}

export function useGitHubExtendedData() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/github/extended",
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    }
  );

  return {
    data,
    isLoading,
    error,
    refresh: () => mutate(),
  };
}

export function usePublicUserData(username: string) {
  const { data, error, isLoading } = useSWR(
    username ? `/api/github/user/${username}` : null,
    fetcher
  );

  return {
    data,
    isLoading,
    error,
  };
}
