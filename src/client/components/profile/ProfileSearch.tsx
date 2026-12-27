import { useId, useState, useRef, type RefObject } from "react";
import { ArrowRight, ArrowUpRight, CornerUpLeft } from "lucide-react";
import { annualPath } from "@/shared/annual";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useNavigate } from "react-router-dom";
import { parseProfileLogin } from "@/lib/profile-login";
import type { SkyStage } from "@/lib/sky/stage";

interface Props {
  initialLogin?: string;
  sky?: RefObject<SkyStage | undefined>;
  onSealing?: () => void;
  annualYear?: number | null;
  annualOwner?: string;
}

function AnnualPass({ year, target, active, onToggle }: {
  year: number;
  target: string;
  active: boolean;
  onToggle: () => void;
}) {
  const action = active ? "切回海报" : "开始放映";
  const subtitle = target ? "特别放映 · @" + target : active ? "在上方输入 GitHub 用户名" : "限时入口 · 至 1 月 31 日";
  const label = `${year} 年度回顾 · ${active ? action : target ? "放映 @" + target : "输入 GitHub 用户名"}`;
  const ticket = (
    <>
      <span className="gp-pass-year">{year}<i aria-hidden /></span>
      <span className="gp-pass-title">
        <strong>年度回顾</strong>
        <small>{subtitle}</small>
      </span>
      <span className="gp-pass-stub">
        {action}{active ? <CornerUpLeft size={16} aria-hidden /> : <ArrowUpRight size={18} aria-hidden />}
      </span>
    </>
  );
  return target && !active ? (
    <a aria-label={label} href={annualPath(year, "@" + target)}>{ticket}</a>
  ) : (
    <button type="button" aria-label={label} aria-pressed={active} onClick={onToggle}>{ticket}</button>
  );
}

export function ProfileSearch({ initialLogin = "", sky, onSealing, annualYear, annualOwner }: Props) {
  const navigate = useNavigate();
  const [selectedYear, setSelectedYear] = useState<number>();
  const annual = annualYear && selectedYear === annualYear;
  const [invalid, setInvalid] = useState(false);
  const [input, setInput] = useState<string | null>(null);
  const [sealing, setSealing] = useState(false);
  const locked = useRef(false);
  const composing = useRef(false);
  const id = useId();
  const value = input ?? initialLogin;
  const annualLogin = parseProfileLogin(value);
  const mine = initialLogin && annualLogin.toLowerCase() === initialLogin.toLowerCase();
  const label = annual ? "放映回顾" : mine ? "生成我的海报" : "生成海报";

  return (
    <div className="gp-form-wrap">
      <form
        className="gp-field"
        role="search"
        aria-busy={sealing}
        onSubmit={(event) => {
          event.preventDefault();
          if (locked.current || composing.current) return;
          const field = event.currentTarget.querySelector("input");
          if (!field) return;
          const login = parseProfileLogin(field.value);
          if (!login) {
            setInvalid(true);
            field.focus();
            return;
          }
          if (annual && annualYear) {
            window.location.assign(annualPath(annualYear, "@" + login));
            return;
          }
          const open = () => navigate("/p/" + login);
          const scene = sky?.current;
          if (!scene) {
            open();
            return;
          }
          // Native submit covers both Enter and the button, including mobile keyboards.
          locked.current = true;
          setSealing(true);
          onSealing?.();
          scene.submit(login, open);
        }}
      >
        <GitHubIcon aria-hidden size={23} strokeWidth={1.65} />
        <label htmlFor={id} className="gp-skip">
          GitHub 用户名或主页链接
        </label>
        <input
          id={id}
          value={value}
          name="login"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck="false"
          enterKeyHint="go"
          placeholder={annual ? `${annualYear} 年度回顾 · GitHub 用户名` : "GitHub 用户名或主页链接"}
          readOnly={sealing}
          aria-invalid={invalid}
          aria-describedby={invalid ? id + "-error" : undefined}
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.repeat) event.preventDefault();
          }}
          onFocus={(e) => sky?.current?.focus(e.target.value, true)}
          onBlur={(e) => sky?.current?.focus(e.target.value, false)}
          onCompositionStart={() => {
            composing.current = true;
            sky?.current?.write("");
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            sky?.current?.write(e.currentTarget.value);
          }}
          onChange={(e) => {
            if (locked.current) return;
            setInvalid(false);
            setInput(e.target.value);
            if (!composing.current) sky?.current?.write(e.target.value);
          }}
        />
        <button
          className="gp-hero-submit"
          type="submit"
          disabled={sealing}
          aria-label={sealing ? "正在显影" : label}
        >
          <span className="gp-print-label" aria-hidden="true">
            {label}
          </span>
          <ArrowRight size={18} strokeWidth={1.65} aria-hidden />
          {sealing && (
            <span className="gp-printing" aria-hidden="true">
              正在显影
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                <path d="M12 0C13.2 8.9 15 10.7 23 12 15 13.3 13.2 15.1 12 24 10.8 15.1 9 13.3 1 12 9 10.7 10.8 8.9 12 0Z" />
              </svg>
            </span>
          )}
        </button>
      </form>
      {sky && (
        <span className="gp-skip" role="status" aria-atomic="true">
          {sealing ? "正在显影，即将生成海报" : ""}
        </span>
      )}
      {invalid && (
        <p id={id + "-error"} role="alert">
          请输入有效的 GitHub 用户名或个人主页链接。
        </p>
      )}
      {annualYear && (
        <div className="gp-annual-entry" inert={sealing}>
          <AnnualPass year={annualYear} target={value.trim() ? annualLogin : annualOwner ?? ""}
            active={Boolean(annual)}
            onToggle={() => {
              setSelectedYear(annual ? undefined : annualYear);
              setInvalid(false);
              document.getElementById(id)?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
