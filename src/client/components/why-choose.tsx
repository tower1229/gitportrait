import { BlurFade } from "@/components/blur-fade";
import { Shield, Zap, Palette, BarChart3, Globe, Heart } from "lucide-react";

const advantages = [
  {
    id: "security",
    title: "Secure & Private",
    description:
      "Your data is protected with enterprise-grade security. We only access public GitHub data with your permission.",
    icon: Shield,
    gradient: "from-green-500/20 to-blue-500/20",
    iconColor: "text-green-400",
    features: [
      "OAuth Authentication",
      "Read-only Access",
      "Data Encryption",
      "GDPR Compliant",
    ],
  },
  {
    id: "ai-powered",
    title: "AI-Powered Insights",
    description:
      "Advanced AI analyzes your coding patterns, collaboration style, and project impact to provide meaningful insights.",
    icon: Zap,
    gradient: "from-purple-500/20 to-pink-500/20",
    iconColor: "text-purple-400",
    features: [
      "Smart Analysis",
      "Pattern Recognition",
      "Personalized Metrics",
      "Trend Detection",
    ],
  },
  {
    id: "design",
    title: "Beautiful Design",
    description:
      "Professional templates designed by experts. Customize colors, fonts, and layouts to match your brand.",
    icon: Palette,
    gradient: "from-orange-500/20 to-yellow-500/20",
    iconColor: "text-orange-400",
    features: [
      "Multiple Themes",
      "Custom Branding",
      "High Quality Export",
      "Responsive Design",
    ],
  },
  {
    id: "analytics",
    title: "Analytics Dashboard",
    description:
      "Track your card performance, engagement metrics, and audience insights with detailed analytics.",
    icon: BarChart3,
    gradient: "from-blue-500/20 to-cyan-500/20",
    iconColor: "text-blue-400",
    features: [
      "Performance Tracking",
      "Engagement Metrics",
      "Audience Insights",
      "Real-time Data",
    ],
  },
  {
    id: "global",
    title: "Global Community",
    description:
      "Join thousands of developers worldwide who use our platform to showcase their work and connect.",
    icon: Globe,
    gradient: "from-teal-500/20 to-green-500/20",
    iconColor: "text-teal-400",
    features: [
      "Developer Network",
      "Community Features",
      "Global Reach",
      "Collaboration Tools",
    ],
  },
  {
    id: "support",
    title: "24/7 Support",
    description:
      "Get help whenever you need it. Our support team is available around the clock to assist you.",
    icon: Heart,
    gradient: "from-pink-500/20 to-red-500/20",
    iconColor: "text-pink-400",
    features: [
      "Live Chat",
      "Email Support",
      "Documentation",
      "Video Tutorials",
    ],
  },
];

export function WhyChoose() {
  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* 标题区域 */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">Why Choose Us</h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              Discover what makes us the ultimate choice for developers who want
              to showcase their impact
            </p>
          </BlurFade>
        </div>

        {/* 优势网格 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {advantages.map((advantage, index) => (
            <BlurFade key={advantage.id} delay={300 + index * 100}>
              <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300 hover:border-primary/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group">
                <div className="card-body p-6">
                  {/* 图标 */}
                  <div
                    className={`flex items-center justify-center w-16 h-16 bg-gradient-to-br ${advantage.gradient} rounded-xl mb-4 group-hover:scale-105 transition-transform`}
                  >
                    <advantage.icon
                      className={`w-8 h-8 ${advantage.iconColor}`}
                    />
                  </div>

                  {/* 标题和描述 */}
                  <h3 className="title-card text-white mb-3">
                    {advantage.title}
                  </h3>
                  <p className="text-sm text-neutral-content mb-4">
                    {advantage.description}
                  </p>

                  {/* 功能列表 */}
                  <div className="space-y-2">
                    {advantage.features.map((feature, featureIndex) => (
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

        {/* 统计数据 */}
        <BlurFade delay={900}>
          <div className="mt-16 grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">50K+</div>
                <div className="metric-label">Active Users</div>
              </div>
            </div>
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">100K+</div>
                <div className="metric-label">Cards Generated</div>
              </div>
            </div>
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">4.8★</div>
                <div className="metric-label">User Rating</div>
              </div>
            </div>
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">99.9%</div>
                <div className="metric-label">Uptime</div>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
