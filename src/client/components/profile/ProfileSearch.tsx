import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

export function ProfileSearch() {
  const { t } = useTranslation();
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
        aria-label={t("cinema.search")}
        placeholder={t("cinema.search")}
        aria-invalid={invalid}
        onChange={() => setInvalid(false)}
      />
      <button type="submit" aria-label={t("cinema.create")}>
        <span>{t("cinema.create")}</span>
        <ArrowRight size={20} />
      </button>
      {invalid && <p role="alert">{t("cinema.invalid")}</p>}
    </form>
  );
}
