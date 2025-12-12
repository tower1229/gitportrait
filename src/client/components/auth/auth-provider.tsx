import { ReactNode, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";

interface AuthProviderProps {
  children: ReactNode;
}

// Session integrity monitor
function SessionMonitor() {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();

  useEffect(() => {
    // Check user data integrity after session loads
    if (!isLoading && isAuthenticated) {
      if (!user || !user.id || user.id === "") {
        console.warn("User data incomplete, signing out...");
        signOut();
      }
    }
  }, [user, isAuthenticated, isLoading, signOut]);

  return null;
}

// Better Auth doesn't need Provider wrapper, render children directly
export function AuthProvider({ children }: AuthProviderProps) {
  return (
    <>
      <SessionMonitor />
      {children}
    </>
  );
}
