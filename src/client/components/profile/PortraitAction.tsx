import { useLayoutEffect, useRef } from "react";
import {
  Check,
  ChevronRight,
  Expand,
  Film,
  LoaderCircle,
  Plus,
  RotateCw,
  UserRound,
} from "lucide-react";
import toast from "react-hot-toast";
import horizonThumb from "../../assets/horizon.webp";
import type { PortraitOffer } from "@/hooks/use-portrait-offer";
import type { usePortraitStage } from "@/hooks/use-portrait-stage";
import { cleanRoleText, formatFrameNumber, isHistoricalPortrait } from "@/shared/poster";
import type { ProfileView, SoulPortraitResult } from "@/shared/types/profile";
import { Verification } from "./Verification";

export type EditorStage = Pick<
  ReturnType<typeof usePortraitStage>,
  | "portraits"
  | "activePortraitId"
  | "backgroundMode"
  | "avatarMode"
  | "temporaryWallpaper"
  | "handleApplyAvatar"
  | "handleUseGithubAvatar"
  | "handleUseWallpaper"
  | "handleApplyCover"
  | "openCurrentReveal"
  | "handlePortraitsSync"
  | "handlePortraitCreated"
>;

interface PortraitProps {
  profile: ProfileView;
  soul?: SoulPortraitResult | null;
  stage: EditorStage;
  offer: PortraitOffer;
  wallpaperThumbUrl?: string;
  changingWallpaper: boolean;
}

function drawLabel(offer: PortraitOffer) {
  if (!offer.ready) return "待解读";
  switch (offer.state) {
    case "failed":
      return "重试";
    case "checking":
      return "查询中…";
    case "drawing":
      return "显影中…";
    case "verify":
      return "取消";
    default:
      return offer.signIn ? "GitHub 登录" : "绘制第一张";
  }
}
function ticketTitle({ ready, state, signIn, blocked }: PortraitOffer) {
  if (!ready) return "解读完成后可绘制专属剧照";
  switch (state) {
    case "failed":
      return "剧照资格查询失败";
    case "checking":
      return "正在查询绘制资格…";
    case "drawing":
      return "正在显影第一张剧照…";
    case "verify":
      return "绘制前请完成验证";
    default:
      return blocked || (signIn ? "登录后绘制你的电影剧照" : "专属电影剧照");
  }
}

function Ticket({ offer }: { offer: PortraitOffer }) {
  const { quota, ready, blocked, drawing, verifying, canDrawMore, state, triggerDraw } = offer;
  const busy = ready && (state === "checking" || drawing);
  const visitor = quota?.authenticated && !quota.isOwner;
  const disabled = !ready || busy || Boolean(blocked && state !== "failed");
  const detail = drawing
    ? "画好后会自动用作封面"
    : verifying
      ? "本次使用 1 次免费额度"
      : `免费 ${quota?.userLimit || 2} 次 · 仅本人 · 账号满 7 天`;
  return (
    <div
      className="gp-film-ticket"
      role="group"
      aria-label="专属电影剧照"
      data-tone={busy ? "busy" : canDrawMore ? "ready" : "quiet"}
      aria-busy={busy}
    >
      <span className="gp-invite-mark" aria-hidden="true">
        <svg
          aria-hidden="true"
          width="35"
          height="40"
          viewBox="0 0 35 40"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.25"
        >
          <g transform="rotate(-9 17 20)" opacity=".65">
            <rect x="3" y="5" width="23" height="29" rx="2" />
            <path d="M6 8v1m0 3v1m0 3v1m0 3v1m0 3v1m0 3v1" />
          </g>
          <g transform="rotate(8 20 20)">
            <rect x="9" y="6" width="23" height="29" rx="2" fill="#261f1c" />
            <path
              d="M12 10h1m2 0h1m2 0h1m2 0h1m2 0h1m2 0h1m-16 21h1m2 0h1m2 0h1m2 0h1m2 0h1m2 0h1"
              opacity=".77"
            />
            <path
              d="M20.5 13c.7 4.8 2.2 6.5 6.8 7.6-4.6 1-6.1 2.6-6.8 7.5-.8-4.9-2.3-6.5-6.9-7.5 4.6-1.1 6.1-2.8 6.9-7.6Z"
              fill="currentColor"
              stroke="none"
            />
          </g>
        </svg>
      </span>
      <div className="gp-ticket-copy" aria-live="polite">
        <strong>{visitor ? "仅限账号本人绘制专属电影剧照" : ticketTitle(offer)}</strong>
        {!blocked && !visitor && <span>{detail}</span>}
      </div>
      {!visitor && (
        <button className="gp-ticket-act" disabled={disabled} onClick={triggerDraw}>
          {drawLabel(offer)}
          {canDrawMore && <ChevronRight size={16} aria-hidden />}
        </button>
      )}
    </div>
  );
}

function ExtraFrame({ offer }: { offer: PortraitOffer }) {
  const { quota, state, canDrawMore, drawing, verifying, triggerDraw } = offer;
  if (!canDrawMore && !drawing && !verifying && state !== "failed") return null;
  const label = canDrawMore
    ? `再绘制一张剧照，剩余 ${quota?.userRemaining} 次`
    : state === "failed"
      ? "重新查询绘制资格"
      : verifying
        ? "取消绘制验证"
        : "正在绘制电影剧照";
  return (
    <button
      className="gp-shot gp-new-shot"
      onClick={triggerDraw}
      title={label}
      aria-label={label}
      disabled={drawing}
    >
      {canDrawMore && (
        <>
          <Plus size={19} aria-hidden />
          <b>再绘一张</b>
        </>
      )}
      {drawing && <LoaderCircle size={17} className="gp-spin" aria-hidden />}
      <span>
        {canDrawMore ? `剩 ${quota?.userRemaining}/${quota?.userLimit}` : drawLabel(offer)}
      </span>
    </button>
  );
}

function Selected() {
  return (
    <span className="gp-selected" aria-hidden>
      <Check size={12} />
    </span>
  );
}

function Sources({
  stage,
  offer,
  soul,
  profile,
  wallpaperThumbUrl,
  changingWallpaper,
}: PortraitProps) {
  const { portraits, activePortraitId, backgroundMode, temporaryWallpaper, openCurrentReveal } =
    stage;
  const current = portraits.find((item) => item.id === activePortraitId) ?? portraits[0];
  const landscape = backgroundMode === "wallpaper";
  const historical = current && isHistoricalPortrait(current, soul);
  const role =
    cleanRoleText(current?.movieRole) ||
    (!historical && cleanRoleText(soul?.movieRole)) ||
    "电影剧照";
  const wallTitle = temporaryWallpaper
    ? wallpaperThumbUrl
      ? "使用这张风景壁纸"
      : "切换为风景壁纸"
    : landscape
      ? "再点一次换一张风景壁纸"
      : "切换为风景壁纸";
  const currentName = temporaryWallpaper
    ? wallpaperThumbUrl
      ? "临时风景预览"
      : "正在切换风景"
    : portraits.length > 1
      ? profile.isOwner && offer.quota?.userLimit
        ? `已绘制 ${portraits.length} / ${offer.quota.userLimit} 张`
        : `共 ${portraits.length} 张剧照`
      : landscape
        ? "点风景图换一张"
        : (historical ? "过往剧照 · " : "") + role;
  return (
    <div className="gp-setting gp-ctl-line">
      <div className="gp-ctl-label">
        <Film size={18} aria-hidden /> 海报画面
        <span className="gp-current-name" aria-live="polite">
          {currentName}
        </span>
        {current && (
          <button
            className="gp-show-original"
            title="放大查看剧照原图"
            aria-label="查看剧照原图"
            aria-haspopup="dialog"
            onClick={openCurrentReveal}
          >
            <Expand size={15} aria-hidden /> 查看原图
          </button>
        )}
      </div>
      <div className="gp-sources" role="group" aria-label="选择海报画面">
        <button
          className="gp-shot"
          onClick={stage.handleUseWallpaper}
          aria-label={wallTitle}
          aria-busy={changingWallpaper}
          disabled={changingWallpaper}
          aria-pressed={landscape && !temporaryWallpaper}
          title={wallTitle}
        >
          <img src={wallpaperThumbUrl || horizonThumb} alt="" />
          <span className="gp-inshot">
            <RotateCw size={13} aria-hidden className={changingWallpaper ? "gp-spin" : undefined} />
            {changingWallpaper || (temporaryWallpaper && !wallpaperThumbUrl)
              ? "切换中"
              : temporaryWallpaper
                ? "选用"
                : landscape
                  ? current
                    ? "封面"
                    : "换图"
                  : "风景"}
          </span>
          {landscape && !temporaryWallpaper && <Selected />}
        </button>
        {portraits.map((item, idx) => {
          const on = !landscape && item.id === activePortraitId;
          const frame = formatFrameNumber(idx);
          return (
            <button
              key={item.id}
              className="gp-shot"
              aria-pressed={on}
              aria-label={`剧照 ${frame}，${on ? "查看原图" : "设为封面"}`}
              title={on ? "点击查看原图" : `将剧照 ${frame} 设为海报封面`}
              onClick={on ? openCurrentReveal : () => stage.handleApplyCover(item.id)}
            >
              <span className="gp-crop-frame">
                <img src={item.imageUrl} alt="" />
              </span>
              <span className="gp-inshot">
                <span>{frame}</span> {on ? "封面" : "剧照"}
              </span>
              {on && <Selected />}
            </button>
          );
        })}
        {current && <ExtraFrame offer={offer} />}
      </div>
    </div>
  );
}

function Faces({ stage, profile }: Pick<PortraitProps, "stage" | "profile">) {
  const { portraits, activePortraitId, avatarMode, backgroundMode } = stage;
  // A photo cover and its face share a frame ID. On landscapes either face is available.
  const pair = portraits.length > 1 && backgroundMode === "wallpaper";
  return (
    <div className="gp-setting gp-face-line" data-pair={pair}>
      <span className="gp-setting-name">
        <UserRound size={18} aria-hidden />
        头像
      </span>
      <div role="group" aria-label="海报头像" className="gp-faces">
        <button
          className="gp-face"
          aria-label="使用 GitHub 原头像"
          aria-pressed={avatarMode === "github"}
          onClick={stage.handleUseGithubAvatar}
        >
          <span className="gp-login-avatar">
            <img src={profile.identity.avatarUrl} alt="" referrerPolicy="no-referrer" />
          </span>
          GitHub
        </button>
        {portraits.map((item, idx) => {
          const active = item.id === activePortraitId;
          if (!pair && !active) return null;
          const caption = portraits.length === 1 ? "剧照" : `剧照 ${formatFrameNumber(idx)}`;
          return (
            <button
              key={item.id}
              className="gp-face"
              aria-label={`使用${caption}${portraits.length > 1 ? " " : ""}头像`}
              aria-pressed={avatarMode === "portrait" && active}
              onClick={() => stage.handleApplyAvatar(item.id)}
            >
              <span className="gp-still-face">
                <span className="gp-crop-frame">
                  <img src={item.imageUrl} alt="" />
                </span>
              </span>
              <span>{caption}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PortraitAction(props: PortraitProps & { editing: boolean }) {
  const { profile, stage, offer, editing } = props;
  const hasFilms = stage.portraits.length > 0;
  const { verifying, siteKey, draw, blocked, quota, drawing } = offer;
  const challenge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (verifying) challenge.current?.scrollIntoView({ block: "nearest" });
  }, [verifying]);
  return (
    <>
      {editing && <Sources {...props} />}
      {!hasFilms && !profile.meta.publicCalendar && <Ticket offer={offer} />}
      {verifying && siteKey && (
        <div ref={challenge} className="gp-draw-check">
          {hasFilms && <span>本次将使用 1 次免费额度</span>}
          <Verification
            siteKey={siteKey}
            onToken={draw}
            onFailure={() => {
              offer.cancel();
              toast.error("验证未通过，请重试。");
            }}
          />
        </div>
      )}
      {hasFilms &&
        quota?.isOwner &&
        (drawing || (blocked && stage.portraits.length < quota.userLimit)) && (
          <div className="gp-stage-note" role="status">
            {drawing ? "正在显影电影剧照…" : blocked}
          </div>
        )}
      {hasFilms && editing && <Faces stage={stage} profile={profile} />}
    </>
  );
}
