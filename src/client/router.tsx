import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout/MainLayout";
import Home from "./pages/Home";
import { AuthError } from "./pages/AuthError";
import ProfilePage from "./pages/ProfilePage";
import "./styles/cinema.css";

const About = lazy(() => import("./pages/About"));
const Terms = lazy(() => import("./pages/TermsOfService"));
const SharedCard = lazy(() =>
  import("./pages/SharedCard").then((m) => ({ default: m.SharedCard }))
);

export function AppRouter() {
  return (
    <Suspense fallback={<div className="gp-wait">GitPortrait</div>}>
      <Routes>
        <Route path="/shared/:token" element={<SharedCard />} />
        <Route element={<MainLayout />}>
          <Route index element={<Home />} />
          <Route path="/p/:username" element={<ProfilePage />} />
          <Route path="/about" element={<About />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/auth/error" element={<AuthError />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
