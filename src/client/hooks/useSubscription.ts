import useSWR from "swr";

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  features: string[];
}

interface UserSubscription {
  subscription: {
    id: string;
    planId: string;
    status: string;
    currentPeriodEnd: number;
  } | null;
  plan: string;
  features: {
    maxTemplates: number;
    customBackgrounds: boolean;
    aiDescriptions: boolean;
  };
}

const fetcher = async (url: string) => {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch");
  return res.json();
};

export function useSubscriptionPlans() {
  const { data, error, isLoading } = useSWR<{ plans: SubscriptionPlan[] }>(
    "/api/subscription/plans",
    fetcher
  );

  return {
    plans: data?.plans || [],
    isLoading,
    error,
  };
}

export function useUserSubscription() {
  const { data, error, isLoading, mutate } = useSWR<UserSubscription>(
    "/api/subscription",
    fetcher
  );

  const checkout = async (planId: string) => {
    const res = await fetch("/api/subscription/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ planId }),
    });
    const data = await res.json();
    if (data.checkoutUrl) {
      window.location.href = data.checkoutUrl;
    }
    return data;
  };

  const cancel = async () => {
    const res = await fetch("/api/subscription/cancel", {
      method: "POST",
      credentials: "include",
    });
    const data = await res.json();
    mutate();
    return data;
  };

  return {
    subscription: data?.subscription,
    plan: data?.plan || "free",
    features: data?.features,
    isLoading,
    error,
    checkout,
    cancel,
    refresh: () => mutate(),
  };
}
