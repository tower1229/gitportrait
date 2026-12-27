import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { HeroSection } from "./components/HeroSection";
import { FeatureSection } from "./components/FeatureSection";
import { StandardSection } from "./components/StandardSection";
import { TechSection } from "./components/TechSection";

import "../../styles/pages.css";

export default function AboutPage() {
  return (
    <article className="gp-about" aria-label="关于 GitPortrait">
      <HeroSection />
      <FeatureSection />
      <StandardSection />
      <TechSection />

      <section className="gp-about-cta">
        <h2>
          你的代码，<em>谁来主演？</em>
        </h2>
        <p>输入 GitHub 用户名，免费生成你的代码灵魂海报。</p>
        <Link to="/" state={{ focusSearch: true }} className="gp-make">
          <span>生成我的海报</span>
          <ArrowUpRight size={17} />
        </Link>
      </section>
    </article>
  );
}
