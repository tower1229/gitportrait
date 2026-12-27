const dimensions = [
  {
    title: "代码提交",
    description: "提交频率、代码产出和仓库贡献",
  },
  {
    title: "社区协作",
    description: "拉取请求、议题和代码审查",
  },
  {
    title: "开源影响力",
    description: "项目收获的星标、派生和关注",
  },
  {
    title: "技术探索",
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
    <section className="gp-about-part">
      <div className="gp-about-sub">
        <h2>
          如何计算<em>四维评分</em>
        </h2>
        <span>4 × 25%</span>
      </div>
      <p className="gp-score-copy">
        每个维度满分 100 分，在总分中各占 25%。等级取决于各维度的得分，尤其是达到 80 分的项目数。
      </p>

      <div className="gp-dims">
        {dimensions.map((dim) => (
          <article className="gp-dim" key={dim.title}>
            <h3>{dim.title}</h3>
            <p>{dim.description}</p>
            <small>25%</small>
          </article>
        ))}
      </div>
      <h3>等级说明</h3>
      <div role="list" aria-label="等级说明">
        {levels.map((lvl) => (
          <div key={lvl.level} role="listitem" className="gp-tier">
            <strong>{lvl.level}</strong>
            <b>{lvl.title}</b>
            <span>{lvl.criteria}</span>
            <span>{lvl.desc}</span>
          </div>
        ))}
      </div>
    </section>
  );
};
