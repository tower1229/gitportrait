import { Cloud, Zap, Cpu, Layers } from "lucide-react";

const techStack = [
  {
    name: "Cloudflare Workers",
    icon: Cloud,
    desc: "边缘计算与 R2 图库代理",
  },
  {
    name: "Hono",
    icon: Zap,
    desc: "轻量服务端框架",
  },
  {
    name: "React 19",
    icon: Layers,
    desc: "前端交互与 Canvas 渲染",
  },
  {
    name: "TypeScript",
    icon: Cpu,
    desc: "全栈类型安全",
  },
];

export const TechSection = () => {
  return (
    <section className="gp-about-section">
      <div className="gp-section-head">
        <h2>技术底座</h2>
        <span>EDGE STACK</span>
      </div>
      <div className="gp-tech-list">
        {techStack.map((tech) => (
          <div key={tech.name} className="gp-tech-item">
            <div className="gp-tech-icon">
              <tech.icon size={18} />
            </div>
            <div>
              <strong>{tech.name}</strong>
              <span>{tech.desc}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
