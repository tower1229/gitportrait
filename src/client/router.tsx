import { Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout";
import { useAuth } from "./hooks/use-auth";
import { DataSyncGate } from "./components/auth/DataSyncGate";
import { ExtendedDataGate } from "./components/auth/ExtendedDataGate";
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

function SyncProtectedRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <DataSyncGate>{children}</DataSyncGate>
    </ProtectedRoute>
  );
}

function InsightsProtectedRoute({ children }: { children: React.ReactNode }) {
  return (
    <SyncProtectedRoute>
      <ExtendedDataGate>{children}</ExtendedDataGate>
    </SyncProtectedRoute>
  );
}

export function AppRouter() {
  return (
    <Routes>
      {/* Full-screen pages without MainLayout (for download/screenshot mode) */}
      <Route
        path="/git-card"
        element={
          <SyncProtectedRoute>
            <GitCard />
          </SyncProtectedRoute>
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
            <SyncProtectedRoute>
              <Score />
            </SyncProtectedRoute>
          }
        />
        <Route
          path="/git-insights"
          element={
            <InsightsProtectedRoute>
              <GitInsights />
            </InsightsProtectedRoute>
          }
        />
        <Route
          path="/my-space"
          element={
            <SyncProtectedRoute>
              <MySpace />
            </SyncProtectedRoute>
          }
        />
        <Route
          path="/setting"
          element={
            <SyncProtectedRoute>
              <Settings />
            </SyncProtectedRoute>
          }
        />
        {/* Legacy dashboard routes redirect to my-space */}
        <Route
          path="/dashboard"
          element={<Navigate to="/git-card" replace />}
        />
        <Route
          path="/dashboard/*"
          element={<Navigate to="/git-card" replace />}
        />
      </Route>
    </Routes>
  );
}
