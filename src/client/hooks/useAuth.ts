import { createAuthClient } from "better-auth/react";

// Create the Better Auth client for React
export const authClient = createAuthClient({
  baseURL: window.location.origin,
});

// Export the session hook - Better Auth uses 'get-session' endpoint
export const useSession = authClient.useSession;

// Convenience hook for checking authentication status
export function useAuth() {
  const { data: session, isPending, error } = useSession();
  
  return {
    user: session?.user ?? null,
    session: session?.session ?? null,
    isAuthenticated: !!session?.user,
    isLoading: isPending,
    error,
    signIn: {
      github: () => authClient.signIn.social({ provider: "github" }),
    },
    signOut: () => authClient.signOut(),
  };
}

// Re-export client methods for direct usage
export const { signIn, signOut } = authClient;
