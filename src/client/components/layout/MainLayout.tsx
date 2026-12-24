import { useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Navbar } from "./Navbar";

function decodeUsername(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function MainLayout() {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  useEffect(() => {
    const titles: Record<string, string> = {
      "/about": t("cinema.about"),
      "/terms": t("terms.title"),
      "/auth/error": t("authError.title"),
    };
    const title = pathname.startsWith("/p/")
      ? `@${decodeUsername(pathname.slice(3))} 的代码灵魂海报`
      : titles[pathname] ?? "代码灵魂海报";
    document.title = `${title} · GitPortrait`;
    window.scrollTo(0, 0);
  }, [pathname, t]);

  return (
    <div className="gp" data-home={pathname === "/"}>
      <Navbar />
      <main>
        <Outlet />
      </main>
      <footer className="gp-footer">
        <span>© {new Date().getFullYear()} GitPortrait</span>
        <Link to="/about">{t("cinema.about")}</Link>
        <Link to="/terms">{t("terms.title")}</Link>
      </footer>
    </div>
  );
}
