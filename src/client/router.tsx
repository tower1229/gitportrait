import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth";

// Pages
import Home from "./pages/Home";
import Leaderboard from "./pages/Leaderboard";
import About from "./pages/About";

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

export function AppRouter() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/" element={<Home />} />
      <Route path="/leaderboard" element={<Leaderboard />} />
      <Route path="/about" element={<About />} />
      
      {/* TODO: Add more routes as pages are migrated */}
      {/* <Route path="/shared/:username" element={<Shared />} /> */}
      {/* <Route path="/auth/error" element={<AuthError />} /> */}

      {/* Protected routes */}
      {/* <Route path="/git-card" element={<ProtectedRoute><GitCard /></ProtectedRoute>} /> */}
      {/* <Route path="/git-insights" element={<ProtectedRoute><GitInsights /></ProtectedRoute>} /> */}
      {/* <Route path="/dashboard/*" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} /> */}
      {/* <Route path="/subscription" element={<ProtectedRoute><Subscription /></ProtectedRoute>} /> */}
      {/* <Route path="/my-space" element={<ProtectedRoute><MySpace /></ProtectedRoute>} /> */}

      {/* Catch-all redirect */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
