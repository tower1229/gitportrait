import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { useAuth } from "@/hooks/use-auth";
import { Recovery } from "@/components/ui/Recovery";
import { Navbar } from "./Navbar";
import { REPO_URL, type GalleryContext, type OwnerCard } from "./gallery";

function decodeUsername(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const ROUTE_TITLES: Record<string, string> = {
  "/about": "关于",
  "/terms": "服务条款",
  "/auth/error": "认证错误",
};

export function MainLayout() {
  const { pathname, key, state } = useLocation();
  const lastVisit = useRef({ pathname, key });
  useEffect(() => {
    const title = pathname.startsWith("/p/")
      ? `@${decodeUsername(pathname.slice(3))} 的代码灵魂海报`
      : (ROUTE_TITLES[pathname] ?? "代码灵魂海报");
    document.title = `${title} · GitPortrait`;
    const previous = lastVisit.current;
    lastVisit.current = { pathname, key };
    window.scrollTo(0, 0);
    // Re-submitting the same login at the end of the archive keeps the route.
    // Bring the existing poster back without fetching or resetting the edits.
    if (previous.key === key || (pathname === "/" && state?.focusSearch)) return;
    const poster =
      previous.pathname === pathname && pathname.startsWith("/p/")
        ? document.getElementById("poster")
        : null;
    (poster ?? document.getElementById("main"))?.focus({ preventScroll: true });
  }, [pathname, key, state?.focusSearch]);

  const [paused, setPaused] = useState(false);
  const [lastCard, showCard] = useState<OwnerCard>();
  const { user } = useAuth();
  const card =
    user && lastCard?.login.toLowerCase() === user.username?.toLowerCase() ? lastCard : undefined;
  const page = pathname === "/" ? "home" : pathname.startsWith("/p/") ? "poster" : "info";
  return (
    <div className="gp gp-shell" data-pg={page}>
      {page === "info" && <div className="gp-scene gp-static" aria-hidden />}
      <header className="gp-top">
        <Navbar card={card} />
      </header>
      <main tabIndex={-1} id="main">
        <Suspense fallback={<Recovery heading="GitPortrait" compact />}>
          <Outlet context={{ card, showCard, paused, setPaused } satisfies GalleryContext} />
        </Suspense>
      </main>
      <div className="gp-bottom">
        <footer className="gp-foot">
          <span>
            <BrandMark size={21} />© {new Date().getFullYear()} GitPortrait
          </span>
          <div>
            <NavLink to="/about">关于</NavLink>
            <NavLink to="/terms">服务条款</NavLink>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              GitHub <ArrowUpRight className="gp-caption-github" size={14} aria-hidden />
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
