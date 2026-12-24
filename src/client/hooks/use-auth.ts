import { createAuthClient } from "better-auth/react";

// Create the Better Auth client for React
export const authClient = createAuthClient({
  baseURL: window.location.origin,
});

// Extended user type with custom fields from auth config
export interface ExtendedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  createdAt: Date;
  updatedAt: Date;
  // Custom fields from auth/index.ts additionalFields
  githubId: string;
  username: string;
  displayName?: string;
  avatarUrl: string;
}

// Export the session hook - Better Auth uses 'get-session' endpoint
export const useSession = authClient.useSession;

// Convenience hook for checking authentication status
export function useAuth() {
  const { data: session, isPending, error } = useSession();

  // Cast user to ExtendedUser since we have custom fields
  const user = session?.user as ExtendedUser | undefined;

  return {
    user: user ?? null,
    session: session,
    isAuthenticated: !!session?.user,
    isLoading: isPending,
    error,
    // Simple signIn function that triggers GitHub OAuth
    signIn: () =>
      authClient.signIn.social({
        provider: "github",
        callbackURL: "/",
      }),
    // Simple signOut function
    signOut: () => authClient.signOut(),
  };
}

// Re-export client methods for direct usage
export const { signIn, signOut, linkSocial } = authClient;
