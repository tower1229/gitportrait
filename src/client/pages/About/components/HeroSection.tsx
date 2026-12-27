import { BrandMark } from "@/components/ui/brand-mark";
import evan from "../../../../../docs/assets/poster-yyx990803.jpg";
import anthony from "../../../../../docs/assets/poster-antfu.jpg";
import portrait from "../../../../../docs/assets/poster-tower1229.jpg";

export function HeroSection() {
  return (
    <section className="gp-about-intro">
      <div>
        <div className="gp-about-mast">
          <BrandMark size={18} variant="monochrome" optical="small" />
          关于 GitPortrait
        </div>
        <h1>
          从提交记录里，
          <br />
          <em>读懂一个人</em>
        </h1>
        <p>
          有人连续几个月维护同一个仓库，有人只在周末集中写代码。GitPortrait
          把这些习惯和你的代表作放在一起，从文学与电影经典中找出与你相似的角色。
        </p>
      </div>
      <figure className="gp-about-still" aria-label="三张开发者海报">
        <img alt="Evan You 的海报" src={evan} />
        <img alt="Anthony Fu 的海报" src={anthony} />
        <img alt="秩序解题者的海报" src={portrait} />
      </figure>
    </section>
  );
}
