
import { BlurFade } from "./blur-fade";
import { GetStartedButton } from "./auth/get-started-button";
import { ArrowRight } from "lucide-react";
import { Badge } from "./ui/badge";
import { BorderBeam } from "./magicui/dynamic-imports";
import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";

export function Hero() {
  const { t } = useTranslation();

  const showCaseImages = [
    "/preview/activity.png",
    "/preview/contribute.png",
    "/preview/flomo.jpg",
    "/preview/dimension.jpg",
    "/preview/statistics.jpg",
    "/preview/linktree.png",
    "/preview/ai-portrait.png",
  ];

  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [imagesLoaded, setImagesLoaded] = useState(false);

  // Preload all images
  useEffect(() => {
    const preloadImages = async () => {
      const imagePromises = showCaseImages.map((src) => {
        return new Promise<void>((resolve, reject) => {
          const img = new window.Image();
          img.onload = () => resolve();
          img.onerror = () => reject();
          img.src = src;
        });
      });

      try {
        await Promise.all(imagePromises);
        setImagesLoaded(true);
      } catch (error) {
        console.error("Failed to preload images:", error);
        setImagesLoaded(true);
      }
    };

    preloadImages();
  }, []);

  // Auto cycle images (only after images are loaded)
  useEffect(() => {
    if (!imagesLoaded) return;

    const interval = setInterval(() => {
      setCurrentImageIndex(
        (prevIndex) => (prevIndex + 1) % showCaseImages.length
      );
    }, 7000);

    return () => clearInterval(interval);
  }, [imagesLoaded, showCaseImages.length]);

  const currentImage = showCaseImages[currentImageIndex];

  return (
    <section className="relative min-h-screen flex items-center justify-center overflow-hidden pt-20 bg-modern">
      {/* Modern grid background */}
      <div className="fixed inset-0 opacity-[0.03] pointer-events-none bg-grid-modern" />

      {/* Main content container */}
      <div className="container-modern relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-center">
          {/* Left content area */}
          <div className="text-left">
            {/* Experimental badge */}
            <BlurFade delay={100}>
              <Badge
                variant="secondary"
                size="lg"
                className="mb-6 lg:mb-8 text-sm"
              >
                {t("home.badge", "Experimental")}
              </Badge>
            </BlurFade>

            {/* Main title */}
            <BlurFade delay={200}>
              <h1 className="title-hero mb-4 lg:mb-6 text-primary">
                {t("home.title", "GitPortrait")}
              </h1>
            </BlurFade>

            {/* Subtitle */}
            <BlurFade delay={300}>
              <p className="text-base-content text-2xl lg:text-3xl mb-2 lg:mb-4">
                {t("home.subtitle", "Intelligent Portrait Solution")}
              </p>
            </BlurFade>

            <BlurFade delay={400}>
              <p className="text-neutral-content-content lg:text-lg mb-6 lg:mb-8 ">
                {t(
                  "home.description",
                  "Transform your GitHub contributions into beautiful developer profile cards with AI-powered insights and stunning visualizations."
                )}
              </p>
            </BlurFade>

            {/* CTA buttons */}
            <BlurFade delay={400}>
              <div className="flex flex-col sm:flex-row items-start gap-3 lg:gap-4 mb-6 lg:mb-8">
                <GetStartedButton label={t("cta.generateMyCard", "Generate My Card")} />
                <a href="/leaderboard" className="btn btn-outline btn-lg">
                  {t("cta.viewRankings", "View Rankings")}
                  <ArrowRight
                    size={16}
                    className="group-hover:translate-x-1 transition-transform"
                  />
                </a>
              </div>
            </BlurFade>
          </div>

          {/* Right image area */}
          <BlurFade delay={500}>
            <div className="relative rounded-lg overflow-hidden shadow-lg ">
              {!imagesLoaded ? (
                // Loading state
                <div className="aspect-square bg-linear-to-br from-gray-100 to-gray-200 dark:from-gray-800 dark:to-gray-900 flex items-center justify-center">
                  <div className="text-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2"></div>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {t("home.loadingPreviews", "Loading previews...")}
                    </p>
                  </div>
                </div>
              ) : (
                // Image display area
                <div
                  className="bg-cover bg-center transition-all duration-1000 ease-in-out"
                  style={{ backgroundImage: `url(${currentImage})` }}
                >
                  <div className="aspect-square backdrop-blur">
                    <img
                      src={currentImage}
                      alt="GitHub Card Preview"
                      className="w-full h-full object-contain transition-all duration-1000 ease-in-out"
                    />
                  </div>
                </div>
              )}

              {/* Image indicators - only shown after images are loaded */}
              {imagesLoaded && (
                <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 flex space-x-2">
                  {showCaseImages.map((_, index) => (
                    <button
                      key={index}
                      onClick={() => setCurrentImageIndex(index)}
                      className={`w-2 h-2 rounded-full transition-all duration-300 ${index === currentImageIndex
                        ? "bg-primary scale-125"
                        : "bg-white/50 hover:bg-white/75"
                        }`}
                      aria-label={`Go to image ${index + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </BlurFade>
        </div>
      </div>
    </section>
  );
}
