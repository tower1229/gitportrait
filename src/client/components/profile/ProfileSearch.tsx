import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useNavigate } from "react-router-dom";

export function ProfileSearch() {
  const navigate = useNavigate();
  const [invalid, setInvalid] = useState(false);

  return (
    <form
      className="gp-search"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const input = event.currentTarget.elements.namedItem(
          "login"
        ) as HTMLInputElement;
        const raw = input.value.trim();
        const login =
          raw.match(
            /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/?(?:[?#].*)?$/i
          )?.[1] ?? raw.replace(/^@/, "");
        if (!/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login)) {
          setInvalid(true);
          input.focus();
          return;
        }
        navigate(`/p/${login}`);
      }}
    >
      <GitHubIcon aria-hidden size={24} />
      <input
        name="login"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck="false"
        aria-label="GitHub 用户名或主页链接"
        placeholder="GitHub 用户名或主页链接"
        aria-invalid={invalid}
        onChange={() => setInvalid(false)}
      />
      <button type="submit" aria-label="生成海报">
        <span>生成海报</span>
        <ArrowRight size={20} />
      </button>
      {invalid && (
        <p role="alert">请输入有效的 GitHub 用户名或个人主页链接。</p>
      )}
    </form>
  );
}
