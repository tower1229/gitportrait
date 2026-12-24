import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { MainLayout } from "./components/layout/MainLayout";
import Home from "./pages/Home";
import { AuthError } from "./pages/AuthError";
import "./styles/cinema.css";

const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const About = lazy(() => import("./pages/About/index"));
const Terms = lazy(() => import("./pages/TermsOfService"));

export function AppRouter() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<Home />} />
        <Route path="/p/:username" element={<ProfilePage />} />
        <Route path="/about" element={<About />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/auth/error" element={<AuthError />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
