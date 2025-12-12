import { BlurFade } from "@/components/blur-fade";
import { Github, Zap, Share2, BarChart3, Sparkles, Users } from "lucide-react";

const steps = [
  {
    id: 1,
    title: "Connect GitHub",
    description:
      "Securely connect your GitHub account with OAuth authentication",
    icon: Github,
    gradient: "from-purple-500/20 to-pink-500/20",
    iconColor: "text-purple-400",
    features: ["OAuth Security", "Read-only Access", "Instant Sync"],
  },
  {
    id: 2,
    title: "AI Analysis",
    description: "Advanced AI analyzes your contributions and coding patterns",
    icon: Zap,
    gradient: "from-green-500/20 to-blue-500/20",
    iconColor: "text-green-400",
    features: ["Smart Insights", "Pattern Recognition", "Personalized Metrics"],
  },
  {
    id: 3,
    title: "Create Card",
    description: "Generate beautiful, customizable cards with your data",
    icon: Sparkles,
    gradient: "from-orange-500/20 to-yellow-500/20",
    iconColor: "text-orange-400",
    features: ["Multiple Themes", "Custom Branding", "High Quality Export"],
  },
  {
    id: 4,
    title: "Share & Track",
    description: "Share your card and track engagement analytics",
    icon: Share2,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-400",
    features: ["Social Sharing", "Analytics Dashboard", "Performance Tracking"],
  },
];

export function HowItWorks() {
  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* 标题区域 */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">How It Works</h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              Simple steps to create your professional developer profile card
            </p>
          </BlurFade>
        </div>

        {/* 步骤展示 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          {steps.map((step, index) => (
            <BlurFade key={step.id} delay={300 + index * 100}>
              <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300 hover:border-primary/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group">
                <div className="card-body p-6 text-center">
                  {/* 步骤编号 */}
                  <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-gray-700 to-gray-800 rounded-full mb-4 mx-auto group-hover:scale-105 transition-transform">
                    <span className="text-lg font-bold text-white">
                      {step.id}
                    </span>
                  </div>

                  {/* 图标 */}
                  <div
                    className={`flex items-center justify-center w-16 h-16 bg-gradient-to-br ${step.gradient} rounded-xl mb-4 mx-auto group-hover:scale-105 transition-transform`}
                  >
                    <step.icon className={`w-8 h-8 ${step.iconColor}`} />
                  </div>

                  {/* 标题和描述 */}
                  <h3 className="title-card text-white mb-3">{step.title}</h3>
                  <p className="text-sm text-neutral-content mb-4">
                    {step.description}
                  </p>

                  {/* 功能列表 */}
                  <div className="space-y-2">
                    {step.features.map((feature, featureIndex) => (
                      <div
                        key={featureIndex}
                        className="flex items-center gap-2 text-xs text-gray-500"
                      >
                        <div className="w-1.5 h-1.5 bg-gray-600 rounded-full" />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </BlurFade>
          ))}
        </div>

        {/* 统计信息 */}
        <BlurFade delay={700}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-green-500/20 to-blue-500/20 rounded-lg mb-4 mx-auto">
                  <BarChart3 className="w-6 h-6 text-green-400" />
                </div>
                <div className="metric-number-small mb-2">99.9%</div>
                <div className="metric-label">Uptime</div>
              </div>
            </div>

            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-purple-500/20 to-pink-500/20 rounded-lg mb-4 mx-auto">
                  <Zap className="w-6 h-6 text-purple-400" />
                </div>
                <div className="metric-number-small mb-2">&lt;2s</div>
                <div className="metric-label">Generation Time</div>
              </div>
            </div>

            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-orange-500/20 to-yellow-500/20 rounded-lg mb-4 mx-auto">
                  <Users className="w-6 h-6 text-orange-400" />
                </div>
                <div className="metric-number-small mb-2">24/7</div>
                <div className="metric-label">Support</div>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
