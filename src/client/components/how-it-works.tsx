import { BlurFade } from "@/components/blur-fade";
import { Github, Zap, Share2, BarChart3, Sparkles, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

const stepIcons = [Github, Zap, Sparkles, Share2];
const stepGradients = [
  "from-purple-500/20 to-pink-500/20",
  "from-green-500/20 to-blue-500/20",
  "from-orange-500/20 to-yellow-500/20",
  "from-blue-500/20 to-cyan-500/20",
];
const stepIconColors = [
  "text-purple-400",
  "text-green-400",
  "text-orange-400",
  "text-blue-400",
];

export function HowItWorks() {
  const { t } = useTranslation();

  const steps = [
    {
      id: 1,
      titleKey: "howItWorks.step1.title",
      descriptionKey: "howItWorks.step1.description",
      featuresKey: "howItWorks.step1.features",
      fallbackTitle: "Connect GitHub",
      fallbackDescription:
        "Securely connect your GitHub account with OAuth authentication",
      fallbackFeatures: ["OAuth Security", "Read-only Access", "Instant Sync"],
    },
    {
      id: 2,
      titleKey: "howItWorks.step2.title",
      descriptionKey: "howItWorks.step2.description",
      featuresKey: "howItWorks.step2.features",
      fallbackTitle: "AI Analysis",
      fallbackDescription:
        "Advanced AI analyzes your contributions and coding patterns",
      fallbackFeatures: [
        "Smart Insights",
        "Pattern Recognition",
        "Personalized Metrics",
      ],
    },
    {
      id: 3,
      titleKey: "howItWorks.step3.title",
      descriptionKey: "howItWorks.step3.description",
      featuresKey: "howItWorks.step3.features",
      fallbackTitle: "Create Card",
      fallbackDescription:
        "Generate beautiful, customizable cards with your data",
      fallbackFeatures: [
        "Multiple Themes",
        "Custom Branding",
        "High Quality Export",
      ],
    },
    {
      id: 4,
      titleKey: "howItWorks.step4.title",
      descriptionKey: "howItWorks.step4.description",
      featuresKey: "howItWorks.step4.features",
      fallbackTitle: "Share & Track",
      fallbackDescription: "Share your card and track engagement analytics",
      fallbackFeatures: [
        "Social Sharing",
        "Analytics Dashboard",
        "Performance Tracking",
      ],
    },
  ];

  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* Title area */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">
              {t("howItWorks.title", "How It Works")}
            </h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              {t(
                "howItWorks.subtitle",
                "Simple steps to create your professional developer profile card"
              )}
            </p>
          </BlurFade>
        </div>

        {/* Steps display */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          {steps.map((step, index) => {
            const Icon = stepIcons[index];
            const features = t(step.featuresKey, {
              returnObjects: true,
              defaultValue: step.fallbackFeatures,
            }) as string[];

            return (
              <BlurFade key={step.id} delay={300 + index * 100}>
                <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300 hover:border-primary/30 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group">
                  <div className="card-body p-6 text-center">
                    {/* Step number */}
                    <div className="flex items-center justify-center w-12 h-12 bg-gradient-to-br from-gray-700 to-gray-800 rounded-full mb-4 mx-auto group-hover:scale-105 transition-transform">
                      <span className="text-lg font-bold text-white">
                        {step.id}
                      </span>
                    </div>

                    {/* Icon */}
                    <div
                      className={`flex items-center justify-center w-16 h-16 bg-gradient-to-br ${stepGradients[index]} rounded-xl mb-4 mx-auto group-hover:scale-105 transition-transform`}
                    >
                      <Icon className={`w-8 h-8 ${stepIconColors[index]}`} />
                    </div>

                    {/* Title and description */}
                    <h3 className="title-card text-white mb-3">
                      {t(step.titleKey, step.fallbackTitle)}
                    </h3>
                    <p className="text-sm text-neutral-content mb-4">
                      {t(step.descriptionKey, step.fallbackDescription)}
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
