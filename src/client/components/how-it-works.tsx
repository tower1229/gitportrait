import { BlurFade } from "@/components/blur-fade";
import { Github, Zap, Share2, BarChart3, Sparkles, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

const stepIcons = [Github, Zap, Sparkles, Share2];
const stepBackgrounds = [
  "bg-purple-500/10",
  "bg-green-500/10",
  "bg-orange-500/10",
  "bg-blue-500/10",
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
                <div className="p-6 text-center group">
                  {/* Step number */}
                  <div className="flex items-center justify-center w-8 h-8 bg-base-300 rounded-full mb-6 mx-auto">
                    <span className="text-sm font-medium text-base-content/70">
                      {step.id}
                    </span>
                  </div>

                  {/* Icon */}
                  <div
                    className={`flex items-center justify-center w-16 h-16 ${stepBackgrounds[index]} rounded-2xl mb-6 mx-auto`}
                  >
                    <Icon className={`w-8 h-8 ${stepIconColors[index]}`} />
                  </div>

                  {/* Title and description */}
                  <h3 className="text-xl font-semibold text-base-content mb-3">
                    {t(step.titleKey, step.fallbackTitle)}
                  </h3>
                  <p className="text-sm text-base-content/70 mb-6">
                    {t(step.descriptionKey, step.fallbackDescription)}
                  </p>

                  {/* Feature list */}
                  <div className="space-y-3">
                    {features.map((feature, featureIndex) => (
                      <div
                        key={featureIndex}
                        className="flex items-center justify-center gap-2 text-sm text-base-content/60"
                      >
                        <div className="w-1.5 h-1.5 bg-primary/40 rounded-full" />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </BlurFade>
            );
          })}
        </div>
      </div>
    </section>
  );
}
