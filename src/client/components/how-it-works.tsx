import { BlurFade } from "@/components/blur-fade";
import { Zap, Share2, Sparkles } from "lucide-react";
import { GitHubIcon } from "@/components/ui/github-icon";
import { useTranslation } from "react-i18next";

const stepIcons = [GitHubIcon, Zap, Sparkles, Share2];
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

  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* Title area */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">
              {t("howItWorks.title")}
            </h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              {t("howItWorks.subtitle")}
            </p>
          </BlurFade>
        </div>

        {/* Steps display */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
          {stepIcons.map((Icon, index) => {
            const step = `howItWorks.step${index + 1}`;
            const features = t(`${step}.features`, {
              returnObjects: true,
            }) as string[];

            return (
              <BlurFade key={step} delay={300 + index * 100}>
                <div className="p-6 text-center group">
                  {/* Step number */}
                  <div className="flex items-center justify-center w-8 h-8 bg-base-300 rounded-full mb-6 mx-auto">
                    <span className="text-sm font-medium text-base-content/70">
                      {index + 1}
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
                    {t(`${step}.title`)}
                  </h3>
                  <p className="text-sm text-base-content/70 mb-6">
                    {t(`${step}.description`)}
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
