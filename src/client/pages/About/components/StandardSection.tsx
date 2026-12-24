import { Code2, Users, Star, Compass } from "lucide-react";

const dimensions = [
  {
    code: "01",
    title: "代码提交",
    icon: Code2,
    description: "提交频率、代码产出和仓库贡献",
  },
  {
    code: "02",
    title: "社区协作",
    icon: Users,
    description: "拉取请求、议题和代码审查",
  },
  {
    code: "03",
    title: "开源影响力",
    icon: Star,
    description: "项目收获的星标、派生和关注",
  },
  {
    code: "04",
    title: "技术探索",
    icon: Compass,
    description: "编程语言的多样性和持续学习情况",
  },
];

const levels = [
  {
    level: "S",
    title: "多项突出",
    criteria: "至少三项达到 80 分",
    desc: "在多个方向都有突出表现。",
  },
  {
    level: "A",
    title: "双项突出",
    criteria: "两项达到 80 分",
    desc: "有两个明显的优势方向。",
  },
  {
    level: "B",
    title: "单项突出",
    criteria: "一项达到 80 分",
    desc: "在一个方向上表现突出。",
  },
  {
    level: "C",
    title: "稳步发展",
    criteria: "最高分达到 60 分，低于 80 分",
    desc: "已有一定积累，可以继续拓展。",
  },
  {
    level: "D",
    title: "起步积累",
    criteria: "各项均低于 60 分",
    desc: "目前可见的贡献记录较少。",
  },
];

export const StandardSection = () => {
  return (
    <section className="gp-about-section">
      <div className="gp-section-head">
        <h2>
          如何计算<em>四维评分</em>
        </h2>
        <span>4 × 25%</span>
      </div>
      <p className="gp-section-lead">
        每个维度满分 100 分，在总分中各占 25%。等级取决于各维度的得分，尤其是达到
        80 分的项目数。
      </p>

      <div className="gp-grid-4">
        {dimensions.map((dim) => (
          <article key={dim.code} className="gp-card">
            <div className="gp-card-meta">
              <span>DIM {dim.code}</span>
              <dim.icon size={16} />
            </div>
            <h3>{dim.title}</h3>
            <p>{dim.description}</p>
          </article>
        ))}
      </div>

      <div className="gp-grade-panel">
        <h3>
          等级说明
          <span>TIER S — D</span>
        </h3>
        <div className="gp-grid-5">
          {levels.map((lvl) => (
            <div
              key={lvl.level}
              className="gp-grade-card"
              data-tier={lvl.level}
            >
              <div className="gp-grade-letter">{lvl.level}</div>
              <div className="gp-grade-title">{lvl.title}</div>
              <div className="gp-grade-criteria">{lvl.criteria}</div>
              <div className="gp-grade-desc">{lvl.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
