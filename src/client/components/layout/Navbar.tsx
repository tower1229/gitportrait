import { useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowUpRight,
  LogOut,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { githubLogin } from "@/lib/github-login";
import { useAuth } from "@/hooks/use-auth";
import { useSettings } from "@/hooks/use-settings";

export function Navbar() {
  const { pathname } = useLocation();
  const { user, isLoading, signOut } = useAuth();
  const { settings, updateSettings, isSaving, error, refresh } = useSettings();
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [confirming, setConfirming] = useState(false);
  const needsAuth = settings?.privateAccessStatus === "needs_reauth";

  async function changePrivate(includePrivateRepos: boolean) {
    const saved = await updateSettings({ includePrivateRepos });
    if (!saved) return;
    setConfirming(false);
    if (includePrivateRepos && saved.privateAccessStatus === "needs_reauth") {
      await githubLogin(pathname);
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
      toast.error(t("cinema.logoutFailed"));
    }
  }

  return (
    <nav className="gp-nav">
      <Link to="/" className="gp-brand">
        <BrandMark size={30} />
        <span>GitPortrait</span>
      </Link>
      {user ? (
        <>
          <button
            className="gp-avatar"
            aria-label={t("cinema.account")}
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
            aria-label={t("cinema.account")}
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
                  aria-label={t("cinema.close")}
                >
                  <X size={19} />
                </button>
              </header>
              <Link
                to={`/p/${user.username}`}
                onClick={() => dialog.current?.close()}
              >
                {t("cinema.mine")}
                <ArrowUpRight size={17} />
              </Link>
              <label>
                {t("cinema.private")}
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
              {error && (
                <button onClick={refresh}>{t("cinema.retrySettings")}</button>
              )}
              {confirming && (
                <section>
                  <p>{t("cinema.privateNote")}</p>
                  <button
                    disabled={isSaving}
                    onClick={() => changePrivate(true)}
                  >
                    {t("cinema.enable")}
                  </button>
                  <button
                    disabled={isSaving}
                    onClick={() => setConfirming(false)}
                  >
                    {t("cinema.cancel")}
                  </button>
                </section>
              )}
              {needsAuth && settings?.includePrivateRepos && (
                <section>
                  <p>{t("settings.privacy.needsReauthDescription")}</p>
                  <button onClick={() => githubLogin(pathname)}>
                    {t("settings.privacy.reauthorizeGitHub")}
                  </button>
                </section>
              )}
              <button onClick={logout}>
                {t("nav.signOut")}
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
          {t("nav.signIn")}
        </button>
      )}
    </nav>
  );
}
