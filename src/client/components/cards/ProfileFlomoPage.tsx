import { BlurFade } from "@/components/blur-fade";
import { Footer } from "@/components/footer";
import { useEffect, useMemo, useState } from "react";
import { ShareButton } from "@/components/share-button";
import { ProfileContribute } from "@/components/profile-contribute";
import { BingImg } from "@/components/bing-img";
import { NumberTicker } from "@/components/magicui/dynamic-imports";
import { AnimatedGradientText } from "@/components/magicui/animated-gradient-text";
import { cn } from "@/lib/utils";
import { CompleteUserResponse } from "@/types";
import Loading from "@/components/loading";
import { CardHeader } from "@/components/CardHeader";
import { calculateMultiDimensionScores } from "@/lib/github/score";

interface ProfileFlomoPageProps {
  username: string;
  hideMenu?: boolean;
  sharedData?: CompleteUserResponse;
  onDownloadStateChange?: (downloading: boolean) => void;
  backgroundId?: string;
  templateType?: string;
}

export function ProfileFlomoPage({
  username,
  hideMenu = false,
  sharedData,
  onDownloadStateChange,
  backgroundId,
  templateType = "flomo",
}: ProfileFlomoPageProps) {
  // Initialize state with sharedData if available (avoid effect-based setState)
  const [data] = useState<CompleteUserResponse | null>(sharedData || null);
  const [loading] = useState(!sharedData);

  const [isDownloading, setIsDownloading] = useState(false);

  // Forward downloading state to parent component if the prop exists
  useEffect(() => {
    onDownloadStateChange?.(isDownloading);
  }, [isDownloading, onDownloadStateChange]);

  // Memoize score calculation to avoid recalculating on every render
  const multiDimensionScore = useMemo(() => {
    if (!data) return null;
    return calculateMultiDimensionScores({
      commits: data.userData.commits,
      contributedRepos: data.userData.contributedRepos,
      pullRequests: data.userData.pullRequests,
      reviews: data.userData.reviews,
      issues: data.userData.issues,
      totalStars: data.userData.totalStars,
      totalForks: data.userData.totalForks,
      followers: data.userData.followers,
      languageDiversity: data.userData.languageStats?.totalLanguages || 0,
      publicRepos: data.userData.publicRepos,
      following: data.userData.following,
      createdAt: data.userData.createdAt || 0, // Use 0 as fallback (stable value)
    });
  }, [data]);

  if (loading) return <Loading />;
  if (!data || !multiDimensionScore)
    return (
      <div className="bg-linear-to-b flex min-h-screen from-primary via-primary-focus to-base-300 text-primary-content items-center justify-center">
        User not found
      </div>
    );

  return (
    <div className={cn("bg-linear-to-b flex flex-col min-h-screen from-primary via-primary-focus to-base-300 text-primary-content pb-4 px-4 relative justify-center sm:pb-8", (hideMenu || isDownloading) ? "pt-4" : "pt-20")}>
      <BingImg
        className="h-full object-cover w-full top-0 left-0 absolute"
        backgroundId={backgroundId}
        templateType={templateType}
      />

      <div
        className={`relative z-10 w-content max-w-full mx-auto ${isDownloading ? "bg-gray-900/70" : "bg-gray-900/20"
          } backdrop-blur-lg rounded-lg p-4 pt-8`}
      >
        {/* Settings button - only shown if hideMenu is false */}
        {!hideMenu && !isDownloading && (
          <BlurFade delay={100}>
            <div className="flex h-10 relative overflow-hidden justify-end">
              {!isDownloading && (
                <ShareButton
                  templateType="flomo"
                  setIsDownloadingAction={setIsDownloading}
                />
              )}
            </div>
          </BlurFade>
        )}
        {/* header */}
        <BlurFade delay={200}>
          <div className="card">
            <CardHeader userData={data.userData} style={1} />
          </div>
        </BlurFade>

        <ProfileContribute username={username} />

        <div
          className="border-t border-b border-t-gray-300/30 border-b-gray-800/60 my-10 grid py-4 gap-4 grid-cols-2 relative
        ''] before:absolute before:top-0 before:left-0 before:right-0 before:h-[1px] before:bg-gray-800/60
        after:content-[''] after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[1px] after:bg-gray-300/30"
        >
          {[
            {
              label: "Public Repos",
              value: data.userData.publicRepos,
            },
            {
              label: "Followers",
              value: data.userData.followers,
            },
            {
              label: "Total Stars",
              value: data.userData.totalStars,
            },
            {
              label: "Total Commits",
              value: data.userData.commits,
            },
            {
              label: multiDimensionScore.bestDimension,
              value: multiDimensionScore.overallGrade,
            },
          ].map((item) => (
            <div key={item.label} className="pl-2">
              {typeof item.value === "number" ? (
                <NumberTicker
                  value={item.value}
                  className="font-bold text-primary-content text-2xl"
                />
              ) : (
                <div className="float-left group relative mx-auto flex items-center justify-center rounded-2xl bg-base-100 h-10 mb-2 w-10 shadow-[inset_0_-8px_10px_#8fdfff1f] transition-shadow duration-500 ease-out hover:shadow-[inset_0_-5px_10px_#8fdfff3f] ">
                  <span
                    className={cn(
                      "absolute inset-0 block h-full w-full animate-gradient rounded-2xl bg-gradient-to-r from-[#ffaa40]/50 via-[#9c40ff]/50 to-[#ffaa40]/50 bg-[length:300%_100%] p-[1px]"
                    )}
                    style={{
                      WebkitMask:
                        "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                      WebkitMaskComposite: "destination-out",
                      mask: "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
                      maskComposite: "subtract",
                      WebkitClipPath: "padding-box",
                    }}
                  />
                  <AnimatedGradientText className="text-2xl font-bold">
                    {item.value}
                  </AnimatedGradientText>
                </div>
              )}
              <div className="font-normal flex-1 text-sm text-left text-gray-300 clear-both">
                {item.label}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        {
          <BlurFade delay={1300}>
            <Footer showQrcode showStyle={2} templateType={templateType} />
          </BlurFade>
        }
      </div>
    </div>
  );
}
