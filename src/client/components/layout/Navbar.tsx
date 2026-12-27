import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Search } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { GitHubIcon } from "@/components/ui/github-icon";
import { githubLogin } from "@/lib/github-login";
import { useAuth } from "@/hooks/use-auth";
import { REPO_URL, type OwnerCard } from "./gallery";
import { AccountMenu, Avatar } from "./AccountMenu";

export function Navbar({ card }: { card?: OwnerCard }) {
  const { pathname } = useLocation();
  const { user, isLoading } = useAuth();
  const [open, setOpen] = useState(false);
  const [signing, setSigning] = useState(false);
  const busy = signing || isLoading;
  return (
    <nav className="gp-site-nav" aria-label="主导航">
      <Link
        className="gp-wordmark"
        to="/"
        aria-label="GitPortrait 首页"
        onClick={() => {
          if (pathname === "/") window.scrollTo(0, 0);
        }}
      >
        <span>
          <BrandMark size={38} />
          <span className="gp-logotype">GitPortrait</span>
        </span>
        <span className="gp-cn">代码肖像馆</span>
      </Link>
      <div className="gp-menu-tools">
        <Link
          className="gp-nav-search"
          aria-label="搜索开发者"
          title="搜索开发者"
          to="/"
          state={{ focusSearch: true }}
        >
          <Search size={19} />
        </Link>
        <a
          href={REPO_URL}
          className="gp-repo-head"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitPortrait 的 GitHub 仓库"
        >
          <GitHubIcon size={19} strokeWidth={1.65} />
          <span className="gp-repo-text">
            GitHub <ArrowUpRight size={14} />
          </span>
        </a>
        <span className="gp-menu-divider" aria-hidden />
        {user ? (
          <>
            <button
              type="button"
              className="gp-opener"
              aria-haspopup="dialog"
              aria-label={"账户 @" + user.username}
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <span className="gp-avatar-ring">
                <svg viewBox="0 0 40 40" fill="none" aria-hidden>
                  <circle cx="20" cy="20" r="19.4" pathLength="100" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
                <Avatar user={user} />
              </span>
              <ChevronDown size={15} className="gp-menu-chevron" />
            </button>
            {open && (
              <AccountMenu key={user.id} user={user} card={card} onClose={() => setOpen(false)} />
            )}
          </>
        ) : (
          <button
            type="button"
            className="gp-sign-in"
            disabled={busy}
            onClick={async () => {
              setSigning(true);
              try {
                await githubLogin(pathname);
              } finally {
                setSigning(false);
              }
            }}
          >
            <GitHubIcon size={16} strokeWidth={1.65} />
            {busy ? "登录中" : "登录"}
          </button>
        )}
      </div>
    </nav>
  );
}
