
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

      {/* Gradient decorative elements */}
      <div className="absolute top-20 left-10 w-32 h-32 bg-gradient-to-br from-purple-500/20 to-pink-500/20 rounded-full blur-3xl animate-float" />
      <div
        className="absolute bottom-20 right-10 w-40 h-40 bg-gradient-to-br from-green-500/20 to-blue-500/20 rounded-full blur-3xl animate-float"
        style={{ animationDelay: "1s" }}
      />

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
                className="mb-6 lg:mb-8 bg-gradient-to-r from-purple-500/40 via-green-500/40 to-blue-500/40 border border-purple-500/30 text-sm text-base-content"
              >
                {t("home.badge", "Experimental")}
              </Badge>
            </BlurFade>

            {/* Main title */}
            <BlurFade delay={200}>
              <h1 className="title-hero mb-4 lg:mb-6 bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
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

            {/* Assigned to */}
            <BlurFade delay={350}>
              <div className="mb-6 lg:mb-8">
                <p className="text-neutral-content mb-3 lg:mb-4">
                  {t("home.assignedTo", "Assigned to:")}
                </p>
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-purple-500 rounded-full flex items-center justify-center text-white text-xs lg:text-sm font-medium">
                    AT
                  </div>
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-yellow-400 rounded-full flex items-center justify-center text-white text-xs lg:text-sm">
                    😊
                  </div>
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-green-500 rounded-full flex items-center justify-center text-white text-xs lg:text-sm">
                    👨🏾
                  </div>
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-blue-400 rounded-full flex items-center justify-center text-white text-xs lg:text-sm font-medium">
                    MT
                  </div>
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-pink-400 rounded-full flex items-center justify-center text-white text-xs lg:text-sm">
                    😊
                  </div>
                  <div className="w-7 h-7 lg:w-8 lg:h-8 bg-gray-300 rounded-full flex items-center justify-center text-gray-600 text-xs lg:text-sm font-medium">
                    +2
                  </div>
                </div>
              </div>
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
                <div className="aspect-square bg-gradient-to-br from-gray-100 to-gray-200 dark:from-gray-800 dark:to-gray-900 flex items-center justify-center">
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

              <BorderBeam
                duration={12}
                size={400}
                className="from-transparent via-red-500 to-transparent"
              />
              <BorderBeam
                duration={12}
                delay={6}
                size={400}
                borderWidth={2}
                className="from-transparent via-blue-500 to-transparent"
              />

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

      {/* Bottom decoration */}
      <div className="absolute bottom-0 left-1/2 transform -translate-x-1/2 w-96 h-32 bg-gradient-to-t from-orange-500/5 to-transparent rounded-full blur-3xl" />
    </section>
  );
}
