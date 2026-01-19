import { Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout";
import { useAuth } from "./hooks/use-auth";
import {
  Home,
  About,
  Leaderboard,
  GitCard,
  GitInsights,
  Score,
  MySpace,
  Settings,
  Subscription,
  SharedCard,
  AuthError,
  TermsOfService,
} from "./pages";

// Protected route wrapper
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg text-primary"></span>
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
      {/* Full-screen pages without MainLayout (for download/screenshot mode) */}
      <Route
        path="/git-card"
        element={
          <ProtectedRoute>
            <GitCard />
          </ProtectedRoute>
        }
      />
      <Route path="/shared/:token" element={<SharedCard />} />

      {/* Main Layout Routes */}
      <Route element={<MainLayout />}>
        {/* Public Routes */}
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
        <Route path="/subscription" element={<Subscription />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/auth/error" element={<AuthError />} />

        {/* Protected Routes */}
        <Route
          path="/score"
          element={
            <ProtectedRoute>
              <Score />
            </ProtectedRoute>
          }
        />
        <Route
          path="/git-insights"
          element={
            <ProtectedRoute>
              <GitInsights />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-space"
          element={
            <ProtectedRoute>
              <MySpace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/setting"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        {/* Legacy dashboard routes redirect to my-space */}
        <Route
          path="/dashboard"
          element={<Navigate to="/my-space" replace />}
        />
        <Route
          path="/dashboard/*"
          element={<Navigate to="/my-space" replace />}
        />
      </Route>
    </Routes>
  );
}
