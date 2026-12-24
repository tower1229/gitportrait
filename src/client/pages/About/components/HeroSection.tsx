import { BrandMark } from "@/components/ui/brand-mark";

export const HeroSection = () => {
  return (
    <section className="gp-about-hero">
      <div className="gp-kicker" style={{ justifyContent: "center" }}>
        <BrandMark size={16} variant="monochrome" optical="small" />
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
    </section>
  );
};
