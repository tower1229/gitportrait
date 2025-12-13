import { BlurFade } from "@/components/blur-fade";
import { Shield, Zap, Palette, BarChart3, Globe, Heart } from "lucide-react";
import { useTranslation } from "react-i18next";

const advantageIcons = [Shield, Zap, Palette, BarChart3, Globe, Heart];
const advantageGradients = [
  "from-green-500/20 to-blue-500/20",
  "from-purple-500/20 to-pink-500/20",
  "from-orange-500/20 to-yellow-500/20",
  "from-blue-500/20 to-cyan-500/20",
  "from-teal-500/20 to-green-500/20",
  "from-pink-500/20 to-red-500/20",
];
const advantageIconColors = [
  "text-green-400",
  "text-purple-400",
  "text-orange-400",
  "text-blue-400",
  "text-teal-400",
  "text-pink-400",
];

const advantageKeys = [
  "security",
  "aiPowered",
  "design",
  "analytics",
  "global",
  "openSource",
];

const fallbackAdvantages = [
  {
    title: "Secure & Private",
    description:
      "Your data is protected with enterprise-grade security. We only access public GitHub data with your permission.",
    features: [
      "OAuth Authentication",
      "Read-only Access",
      "Data Encryption",
      "GDPR Compliant",
    ],
  },
  {
    title: "AI-Powered Insights",
    description:
      "Advanced AI analyzes your coding patterns, collaboration style, and project impact to provide meaningful insights.",
    features: [
      "Smart Analysis",
      "Pattern Recognition",
      "Personalized Metrics",
      "Trend Detection",
    ],
  },
  {
    title: "Beautiful Design",
    description:
      "Professional templates designed by experts. Customize colors, fonts, and layouts to match your brand.",
    features: [
      "Multiple Themes",
      "Custom Branding",
      "High Quality Export",
      "Responsive Design",
    ],
  },
  {
    title: "Analytics Dashboard",
    description:
      "Track your card performance, engagement metrics, and audience insights with detailed analytics.",
    features: [
      "Performance Tracking",
      "Engagement Metrics",
      "Audience Insights",
      "Real-time Updates",
    ],
  },
  {
    title: "Global Community",
    description:
      "Join thousands of developers worldwide who are showcasing their skills and connecting with opportunities.",
    features: [
      "Worldwide Reach",
      "Developer Network",
      "Career Opportunities",
      "Community Support",
    ],
  },
  {
    title: "Open Source Friendly",
    description:
      "Built by developers, for developers. We believe in transparency and community-driven development.",
    features: [
      "Open Source",
      "Community Driven",
      "Regular Updates",
      "Developer First",
    ],
  },
];

export function WhyChoose() {
  const { t } = useTranslation();

  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* Title area */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">
              {t("whyChoose.title", "Why Choose GitPortrait")}
            </h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              {t(
                "whyChoose.subtitle",
                "Everything you need to showcase your developer identity"
              )}
            </p>
          </BlurFade>
        </div>

        {/* Advantages grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {advantageKeys.map((key, index) => {
            const Icon = advantageIcons[index];
            const fallback = fallbackAdvantages[index];
            const features = t(`whyChoose.${key}.features`, {
              returnObjects: true,
              defaultValue: fallback.features,
            }) as string[];

            return (
              <BlurFade key={key} delay={300 + index * 100}>
                <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300 hover:border-primary/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group">
                  <div className="card-body p-6">
                    {/* Icon */}
                    <div
                      className={`flex items-center justify-center w-16 h-16 bg-gradient-to-br ${advantageGradients[index]} rounded-xl mb-4 group-hover:scale-105 transition-transform`}
                    >
                      <Icon
                        className={`w-8 h-8 ${advantageIconColors[index]}`}
                      />
                    </div>

                    {/* Title and description */}
                    <h3 className="title-card text-white mb-3">
                      {t(`whyChoose.${key}.title`, fallback.title)}
                    </h3>
                    <p className="text-sm text-neutral-content mb-4">
                      {t(`whyChoose.${key}.description`, fallback.description)}
                    </p>

                    {/* Feature list */}
                    <div className="space-y-2">
                      {features.map((feature, featureIndex) => (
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
            );
          })}
        </div>

        {/* Statistics */}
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
