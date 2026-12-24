import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "@/components/ui/brand-mark";
import { FEATURED_DEVELOPERS } from "@/shared/types/profile";
import { ProfileSearch } from "@/components/profile/ProfileSearch";
import horizon from "../assets/horizon.webp";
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
  return (
    <div className="gp-home">
      <link rel="preload" as="image" href={horizon} fetchPriority="high" />
      <section className="gp-hero">
        <div className="gp-kicker">
          <BrandMark size={16} variant="monochrome" optical="small" /> 代码肖像馆
        </div>
        <h1>
          代码里，
          <em>藏着怎样的你？</em>
        </h1>
        <p>{"输入 GitHub 用户名，\n即可生成你的开源故事海报。"}</p>
        <ProfileSearch />
      </section>
      <section className="gp-featured">
        <h2>
          精选开发者
          <span>01 — 04</span>
        </h2>
        <div>
          {FEATURED_DEVELOPERS.map(({ login, label, hintZh }, index) => (
            <Link to={`/p/${login}`} key={login}>
              <img src={covers[login]} alt="" decoding="async" />
              <span className="gp-frame">0{index + 1}</span>
              <ArrowUpRight size={18} />
              <strong>{label}</strong>
              <small>{hintZh}</small>
              <span className="gp-handle">@{login}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
