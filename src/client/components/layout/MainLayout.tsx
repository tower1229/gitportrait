import { Suspense, useEffect } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { BrandMark } from "@/components/ui/brand-mark";
import { Navbar } from "./Navbar";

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
  const { pathname } = useLocation();
  useEffect(() => {
    const title = pathname.startsWith("/p/")
      ? `@${decodeUsername(pathname.slice(3))} 的代码灵魂海报`
      : ROUTE_TITLES[pathname] ?? "代码灵魂海报";
    document.title = `${title} · GitPortrait`;
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="gp" data-home={pathname === "/"}>
      <Navbar />
      <main>
        <Suspense
          fallback={
            <div role="status" className="gp-wait">
              <BrandMark animated size={34} />
              <span className="gp-brand" style={{ marginRight: 0 }}>
                GitPortrait
              </span>
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      <footer className="gp-footer">
        <span>© {new Date().getFullYear()} GitPortrait</span>
        <Link to="/about">关于</Link>
        <Link to="/terms">服务条款</Link>
        <a
          href="https://github.com/tower1229/gitportrait"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
      </footer>
    </div>
  );
}
