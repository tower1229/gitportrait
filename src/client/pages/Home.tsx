import { TemplateShowcase } from "../components/template-showcase";
import { Hero } from "../components/hero";
import { HowItWorks } from "../components/how-it-works";

import { FAQ } from "../components/faq";
import { LeaderboardPreview } from "../components/leaderboard/LeaderboardPreview";
import { useTranslation } from "react-i18next";
import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/use-auth";

export default function HomePage() {
  const { t } = useTranslation();
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-modern">
        <span className="loading loading-spinner loading-lg text-primary" />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/git-card" replace />;
  }

  return (
    <>
      {/* Modern background */}
      <div className="relative min-h-screen bg-modern">
        {/* Modern grid background */}
        <div className="fixed inset-0 opacity-[0.02] pointer-events-none bg-grid-modern" />

        {/* Hero section */}
        <Hero />

        {/* Popular Cards section (moved above LeaderboardPreview per CTA redesign) */}
        <section id="themes" className="py-20 relative">
          <div className="container-modern">
            <div className="text-center mb-16">
              <h2 className="title-section mb-4 text-primary">
                {t("home.popularCards", "Popular Cards")}
              </h2>
              <p className="text-neutral-content max-w-2xl mx-auto">
                {t(
                  "home.popularCardsDesc",
                  "See what developers are sharing"
                )}
              </p>
            </div>
            <TemplateShowcase />
          </div>
        </section>

        {/* PRD-03: Leaderboard preview section */}
        <LeaderboardPreview />

        {/* How it works section */}
        <HowItWorks />



        {/* FAQ section */}
        <FAQ />
      </div>
    </>
  );
}
