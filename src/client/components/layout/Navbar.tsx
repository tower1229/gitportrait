import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowUpRight, LogOut, X } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { GitHubIcon } from "@/components/ui/github-icon";
import toast from "react-hot-toast";
import {
  githubAuthorizePrivateRepos,
  githubLogin,
} from "@/lib/github-login";
import { useAuth } from "@/hooks/use-auth";
import { useSettings } from "@/hooks/use-settings";

const REPO_URL = "https://github.com/tower1229/gitportrait";

export function Navbar() {
  const { pathname } = useLocation();
  const { user, isLoading, signOut } = useAuth();
  const { settings, updateSettings, isSaving, error, refresh } = useSettings();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const needsAuth = settings?.privateAccessStatus === "needs_reauth";

  async function changePrivate(includePrivateRepos: boolean) {
    const saved = await updateSettings({ includePrivateRepos });
    if (!saved) return;
    setConfirming(false);
    if (includePrivateRepos && saved.privateAccessStatus === "needs_reauth") {
      await githubAuthorizePrivateRepos(pathname);
      return;
    }
    window.location.reload();
  }

  async function logout() {
    try {
      const result = await signOut();
      if (result.error) throw result.error;
      // Discard owner-only data even when staying on the same route.
      window.location.reload();
    } catch {
      toast.error("退出失败，请重试。");
    }
  }

  return (
    <nav className="gp-nav">
      <Link to="/" className="gp-brand">
        <BrandMark size={30} />
        <span>GitPortrait</span>
      </Link>
      <div className="gp-nav-actions">
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="gp-repo"
          aria-label="GitHub 开源仓库"
          title="GitHub 开源仓库"
        >
          <GitHubIcon size={18} />
        </a>
        {user ? (
          <>
            <button
              className="gp-avatar"
              aria-label="账户"
              aria-haspopup="dialog"
              onClick={() => dialog.current?.showModal()}
            >
              {user.avatarUrl || user.image ? (
                <img src={user.avatarUrl || user.image!} alt="" />
              ) : (
                <GitHubIcon size={20} />
              )}
            </button>
            <dialog
              ref={dialog}
              aria-label="账户"
              className="gp-drawer"
              onClose={() => setConfirming(false)}
              onClick={(event) => {
                if (event.target === dialog.current) dialog.current.close();
              }}
            >
              <div>
                <header>
                  <strong>@{user.username}</strong>
                  <button
                    onClick={() => dialog.current?.close()}
                    aria-label="关闭"
                  >
                    <X size={19} />
                  </button>
                </header>
                <Link
                  to={`/p/${user.username}`}
                  onClick={() => dialog.current?.close()}
                >
                  查看我的灵魂卡
                  <ArrowUpRight size={17} />
                </Link>
                <label>
                  包含私有仓库统计
                  <input
                    type="checkbox"
                    role="switch"
                    checked={settings?.includePrivateRepos ?? false}
                    disabled={!settings || isSaving}
                    onChange={(event) => {
                      if (event.target.checked) setConfirming(true);
                      else void changePrivate(false);
                    }}
                  />
                </label>
                {error && <button onClick={refresh}>重新加载设置</button>}
                {confirming && (
                  <section>
                    <p>
                      授权 GitHub 的 repo 权限后，个人海报和导出的图片将包含私有仓库统计。
                    </p>
                    <button
                      disabled={isSaving}
                      onClick={() => changePrivate(true)}
                    >
                      继续授权
                    </button>
                    <button
                      disabled={isSaving}
                      onClick={() => setConfirming(false)}
                    >
                      取消
                    </button>
                  </section>
                )}
                {needsAuth && settings?.includePrivateRepos && (
                  <section>
                    <p>
                      开启私有仓库访问需要 repo OAuth 权限。请重新授权 GitHub 后继续。
                    </p>
                    <button
                      onClick={() => githubAuthorizePrivateRepos(pathname)}
                    >
                      重新授权 GitHub
                    </button>
                  </section>
                )}
                <button onClick={logout}>
                  退出登录
                  <LogOut size={16} />
                </button>
              </div>
            </dialog>
          </>
        ) : (
          <button
            className="gp-login"
            disabled={isLoading}
            onClick={() => githubLogin(pathname)}
          >
            <GitHubIcon size={17} />
            登录
          </button>
        )}
      </div>
    </nav>
  );
}
