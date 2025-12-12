
import useSWR from "swr";
import { useAuth } from "./use-auth";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useShareStats() {
  const { user, isAuthenticated } = useAuth();

  const { data, error, isLoading, mutate } = useSWR(
    isAuthenticated && user?.id ? "/api/share/stats" : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    }
  );

  return {
    data,
    error,
    isLoading,
    refresh: mutate,
    isAuthenticated: isAuthenticated && !!user?.id,
  };
}
