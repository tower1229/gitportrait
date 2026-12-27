import { useId, useState, useRef, type RefObject } from "react";
import { ArrowRight } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useNavigate } from "react-router-dom";
import { parseProfileLogin } from "@/lib/profile-login";
import type { SkyStage } from "@/lib/sky/stage";

interface Props {
  initialLogin?: string;
  sky?: RefObject<SkyStage | undefined>;
  onSealing?: () => void;
}

export function ProfileSearch({ initialLogin = "", sky, onSealing }: Props) {
  const navigate = useNavigate();
  const [invalid, setInvalid] = useState(false);
  const [input, setInput] = useState<string | null>(null);
  const [sealing, setSealing] = useState(false);
  const locked = useRef(false);
  const composing = useRef(false);
  const id = useId();
  const value = input ?? initialLogin;
  const mine =
    initialLogin && parseProfileLogin(value).toLowerCase() === initialLogin.toLowerCase();
  const label = mine ? "生成我的海报" : "生成海报";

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
          placeholder="GitHub 用户名或主页链接"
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
    </div>
  );
}
