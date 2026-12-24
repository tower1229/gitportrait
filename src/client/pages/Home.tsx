import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BrandMark } from "@/components/ui/brand-mark";
import { FEATURED_DEVELOPERS } from "@/shared/types/profile";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import alpine from "../assets/alpine.webp";
import skyline from "../assets/skyline.webp";
import temple from "../assets/temple.webp";
import signal from "../assets/signal.webp";

const covers = {
  torvalds: alpine,
  antfu: skyline,
  yyx990803: temple,
  sindresorhus: signal,
};

export default function Home() {
  const { t } = useTranslation();
  return (
    <div className="gp-home">
      <section className="gp-hero">
        <div className="gp-kicker">
          <BrandMark size={16} variant="monochrome" optical="small" /> {t("cinema.kicker")}
        </div>
        <h1>
          {t("cinema.headline")}
          <em>{t("cinema.highlight")}</em>
        </h1>
        <p>{t("cinema.subtitle")}</p>
        <ProfileSearch />
      </section>
      <section className="gp-featured">
        <h2>
          {t("cinema.featured")}
          <span>01 — 04</span>
        </h2>
        <div>
          {FEATURED_DEVELOPERS.map(
            ({ login, label, hintZh }, index) => (
              <Link to={`/p/${login}`} key={login}>
                <img src={covers[login]} alt="" />
                <span className="gp-frame">0{index + 1}</span>
                <ArrowUpRight size={18} />
                <strong>{label}</strong>
                <small>{hintZh}</small>
                <span className="gp-handle">@{login}</span>
              </Link>
            )
          )}
        </div>
      </section>
    </div>
  );
}
