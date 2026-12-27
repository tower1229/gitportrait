const techStack = [
  {
    name: "Cloudflare Workers",
    desc: "边缘计算与 R2 图库代理",
  },
  {
    name: "Hono",
    desc: "轻量服务端框架",
  },
  {
    name: "React 19",
    desc: "前端交互与 Canvas 渲染",
  },
  {
    name: "TypeScript",
    desc: "全栈类型安全",
  },
];

export function TechSection() {
  return (
    <section className="gp-about-part">
      <div className="gp-about-sub">
        <h2>技术底座</h2>
      </div>
      <div className="gp-stack">
        {techStack.map((tech) => (
          <div key={tech.name}>
            <b>{tech.name}</b>
            <span>{tech.desc}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
