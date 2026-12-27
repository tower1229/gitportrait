import { useRef, useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  LockKeyhole,
  LogOut,
  RotateCw,
  ShieldCheck,
  X,
} from "lucide-react";
import toast, { resolveValue, useToasterStore } from "react-hot-toast";
import { githubAuthorizePrivateRepos } from "@/lib/github-login";
import { useAuth, type ExtendedUser } from "@/hooks/use-auth";
import { useSettings } from "@/hooks/use-settings";
import { useAnnualYear } from "@/hooks/use-annual-year";
import { annualPath } from "@/shared/annual";
import { Dialog } from "@/components/ui/Dialog";
import { GitHubIcon } from "@/components/ui/github-icon";
import { Waveform } from "@/components/ui/Waveform";
import { REPO_URL, type OwnerCard } from "./gallery";
import fallback from "../../assets/alpine.webp";
import horizon from "../../assets/horizon.webp";

export function Avatar({ user }: { user: ExtendedUser }) {
  const [broken, setBroken] = useState(false);
  const src = user.avatarUrl || user.image;
  return (
    <span className="gp-avatar-image">
      {src && !broken ? (
        <img src={src} alt="" onError={() => setBroken(true)} />
      ) : (
        <GitHubIcon size={20} />
      )}
    </span>
  );
}

function Privacy({ locked }: { locked: boolean }) {
  const { pathname, search } = useLocation();
  const { settings, isLoading, isSaving, error, refresh, updateSettings } = useSettings();
  const [confirming, setConfirming] = useState(false);
  const [linking, setLinking] = useState(false);
  const knob = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const busy = locked || isSaving || linking;
  const enabled = !!settings?.includePrivateRepos;
  const needs = enabled && settings?.privateAccessStatus === "needs_reauth";
  let detail = enabled ? "海报与 PNG 已计入私有贡献。" : "海报与 PNG 可计入私有贡献。";
  detail += "\n分享链接只显示公开资料。";
  if (needs) detail = "需要 GitHub 的 repo 权限。重新授权后才能计入私有贡献。";
  if (error) detail = "设置暂时无法读取，请重新加载。";
  if (isLoading) detail = "正在加载设置…";
  useEffect(() => {
    if (!confirming) return;
    cancel.current?.focus({ preventScroll: true });
    cancel.current?.closest("section")?.scrollIntoView({ block: "nearest" });
  }, [confirming]);
  function decline() {
    setConfirming(false);
    knob.current?.focus();
  }
  async function authorize() {
    setLinking(true);
    try {
      await githubAuthorizePrivateRepos(pathname + search);
    } finally {
      setLinking(false);
    }
  }
  async function changePrivate(includePrivateRepos: boolean) {
    const saved = await updateSettings({ includePrivateRepos });
    if (!saved) return;
    setConfirming(false);
    if (includePrivateRepos && saved.privateAccessStatus === "needs_reauth") {
      await authorize();
      return;
    }
    window.location.reload();
  }
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape" && confirming && !busy) {
          event.preventDefault();
          decline();
        }
      }}
    >
      <div className="gp-private-row">
        <LockKeyhole size={17} aria-hidden />
        <div>
          <strong>包含私有仓库统计</strong>
          <p id="gp-permission-description" aria-live="polite">
            {detail}
          </p>
        </div>
        <button
          ref={knob}
          className="gp-toggle"
          role="switch"
          aria-label="包含私有仓库统计"
          aria-describedby="gp-permission-description"
          aria-checked={enabled}
          aria-expanded={confirming}
          disabled={busy || isLoading || !!error || !settings}
          onClick={() => {
            if (enabled) void changePrivate(false);
            else if (confirming) decline();
            else setConfirming(true);
          }}
        >
          <span className="gp-toggle-track">
            <span className="gp-toggle-knob" />
          </span>
        </button>
      </div>
      {confirming && (
        <section className="gp-conf" aria-label="确认授权">
          <div className="gp-confirm-info">
            <ShieldCheck size={17} aria-hidden />
            <div>
              <strong>需要 GitHub 授权</strong>
              授权后，私有统计将计入个人海报和导出的图片。GitPortrait 会请求 <code>repo</code>{" "}
              权限，以读取私有仓库的贡献记录。
            </div>
          </div>
          <div className="gp-confirm-row">
            <button className="gp-conf-button" ref={cancel} disabled={busy} onClick={decline}>
              取消
            </button>
            <button className="gp-conf-button" disabled={busy} onClick={() => changePrivate(true)}>
              {isSaving ? "保存中…" : "继续授权"}
              <ArrowUpRight size={16} />
            </button>
          </div>
        </section>
      )}
      {needs && !error && (
        <div className="gp-conf">
          <button disabled={busy} aria-busy={linking} onClick={authorize} className="gp-conf-button">
            {linking ? "正在前往 GitHub…" : "重新授权 GitHub"} <ArrowUpRight size={16} />
          </button>
        </div>
      )}
      {error && (
        <div className="gp-conf">
          <button className="gp-conf-button" disabled={busy} onClick={refresh}>
            <RotateCw size={15} />
            重新加载设置
          </button>
        </div>
      )}
    </div>
  );
}

// A modal makes the page's status region inert. Announce new errors here while
// keeping the existing toast lifecycle and auth callbacks in one place.
function AccountNotice() {
  const { toasts } = useToasterStore();
  const [previous] = useState(() => new Set(toasts.map(({ id }) => id)));
  const failure = toasts.find(
    (item) => item.visible && item.type === "error" && !previous.has(item.id),
  );
  return (
    <div className="gp-account-notice" role="alert">
      {failure && resolveValue(failure.message, failure)}
    </div>
  );
}

export function AccountMenu({
  user,
  card,
  onClose,
}: {
  user: ExtendedUser;
  card?: OwnerCard;
  onClose: () => void;
}) {
  const { signOut } = useAuth();
  const annualYear = useAnnualYear();
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try {
      const result = await signOut();
      if (result.error) throw result.error;
      window.location.reload();
    } catch {
      setLeaving(false);
      toast.error("退出失败，请重试。");
    }
  }
  return (
    <Dialog label="账户" className="gp-account-pos" onDismiss={onClose}>
      <section aria-label="我的账户" className="gp-account-card">
        <div className="gp-pass">
          <span>
            <Avatar user={user} />
          </span>
          <div>
            <strong>{user.displayName || user.name || user.username}</strong>
            <span className="gp-pass-handle">@{user.username}</span>
            <span>{card && <Waveform className="gp-pass-wave" weeks={card.weeks} />}</span>
          </div>
          <button aria-label="关闭账户菜单" onClick={onClose}>
            <span>
              <X size={15} />
            </span>
          </button>
        </div>
        <div className="gp-account-inset">
          <Link
            className="gp-link-entry"
            to={"/p/" + user.username}
            onClick={() => {
              onClose();
              window.scrollTo(0, 0);
            }}
          >
            <span className="gp-mini-print">
              <img
                src={card?.cover || fallback}
                alt=""
                onError={(e) => {
                  if (e.currentTarget.getAttribute("src") !== fallback)
                    e.currentTarget.src = fallback;
                }}
              />
            </span>
            <span>
              <span>查看我的灵魂卡</span>
              <strong>{card?.title || "我的代码肖像"}</strong>
            </span>
            <ArrowRight className="gp-account-arrow" size={20} />
          </Link>
          {annualYear && (
            <a className="gp-link-entry gp-account-annual" href={annualPath(annualYear, "@" + user.username)}>
              <span className="gp-mini-print">
                <img src={horizon} alt="" />
              </span>
              <span>
                <span>限时入口&emsp;·&emsp;至 1 月 31 日</span>
                <strong>我的 {annualYear} 年度回顾</strong>
              </span>
              <ArrowRight className="gp-account-arrow" size={20} />
            </a>
          )}
          <Privacy locked={leaving} />
          <div className="gp-account-btm">
            <button disabled={leaving} onClick={logout}>
              <LogOut size={17} />
              {leaving ? "退出中…" : "退出登录"}
            </button>
            <a className="gp-mobile-repo" href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <GitHubIcon size={17} />
              GitHub
              <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
        <AccountNotice />
      </section>
    </Dialog>
  );
}
