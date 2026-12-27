import { ScanLine, Film, SlidersHorizontal } from "lucide-react";

const features = [
  {
    frame: "01",
    icon: ScanLine,
    title: "查看贡献轨迹",
    description: "从历年贡献和近 365 天的活跃记录中，看看哪天最忙、最长连续写了多少天代码。",
  },
  {
    frame: "02",
    icon: Film,
    title: "认识你的角色",
    description: "AI 结合你的仓库、常用语言和提交节奏写下人物侧写，用三条具体线索解释选角。",
  },
  {
    frame: "03",
    icon: SlidersHorizontal,
    title: "定制你的海报",
    description: "选出最想展示的四项数据，保存高清 1:1.28 海报，也可以复制链接，和朋友分享。",
  },
];

export const FeatureSection = () => {
  return (
    <section className="gp-about-part">
      <div className="gp-about-sub">
        <h2>暗房显影流程</h2>
        <span>01 — 03</span>
      </div>
      <div className="gp-step-list">
        {features.map((feature) => (
          <article key={feature.frame}>
            <div className="gp-step-label">
              <feature.icon size={20} aria-hidden />
              {feature.frame}
            </div>
            <h3>{feature.title}</h3>
            <p>{feature.description}</p>
          </article>
        ))}
      </div>
    </section>
  );
};
