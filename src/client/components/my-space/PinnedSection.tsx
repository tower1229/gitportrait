/**
 * PinnedSection Component
 *
 * PRD-07: Displays the pinned AI portrait.
 * - Shows pinned portrait image and tagline
 * - Empty state guides user to Insights to generate portraits
 * - Displays tagline based on user's locale setting
 */

import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import toast from "react-hot-toast";
import { Sparkles, Download, Copy, ExternalLink, Image } from "lucide-react";
import { ModuleSkeleton, ModuleEmpty } from "./ModuleCard";
import type { PortraitHistoryItem } from "../../hooks/use-portrait";

interface PinnedSectionProps {
  pinnedPortrait: PortraitHistoryItem | null;
  isLoading: boolean;
  error: string | null;
}

export function PinnedSection({
  pinnedPortrait,
  isLoading,
  error,
}: PinnedSectionProps) {
  const { i18n } = useTranslation();
  const icon = <Sparkles className="w-5 h-5" />;

  // Determine which tagline to display based on locale
  const isZh = i18n.language?.startsWith("zh");
  const displayTagline = isZh && pinnedPortrait?.taglineZh
    ? pinnedPortrait.taglineZh
    : pinnedPortrait?.tagline;

  if (isLoading) {
    return (
      <div className="card bg-gradient-to-br from-primary/10 to-secondary/10 border border-primary/20">
        <div className="card-body animate-pulse">
          <h2 className="card-title text-lg gap-2">
            {icon}
            Featured Portrait
          </h2>
          <div className="flex flex-col md:flex-row gap-4 mt-4">
            <div className="w-full md:w-48 h-48 bg-base-300 rounded-xl" />
            <div className="flex-1 space-y-3">
              <div className="h-6 bg-base-300 rounded w-3/4" />
              <div className="h-4 bg-base-300 rounded w-1/2" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!pinnedPortrait) {
    return (
      <div className="card bg-gradient-to-br from-primary/5 to-secondary/5 border border-primary/10">
        <div className="card-body">
          <h2 className="card-title text-lg gap-2">
            {icon}
            Featured Portrait
          </h2>
          <div className="text-center py-8">
            <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-base-300 flex items-center justify-center">
              <Image className="w-10 h-10 text-base-content/30" />
            </div>
            <p className="text-base-content/60 mb-4">
              No featured portrait yet.<br />
              Generate AI portraits and pin your favorite!
            </p>
            <Link to="/git-insights" className="btn btn-primary btn-sm">
              <Sparkles className="w-4 h-4" />
              Go to Insights
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleDownload = async () => {
    if (!pinnedPortrait.imageUrl) return;

    try {
      const response = await fetch(pinnedPortrait.imageUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `portrait-${pinnedPortrait.portraitId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Download failed");
    }
  };

  const handleCopyUrl = async () => {
    if (!pinnedPortrait.imageUrl) return;

    try {
      await navigator.clipboard.writeText(pinnedPortrait.imageUrl);
      toast.success("Image URL copied");
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <div className="card bg-gradient-to-br from-primary/10 to-secondary/10 border border-primary/20 overflow-hidden">
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          {icon}
          Featured Portrait
        </h2>

        <div className="flex flex-col md:flex-row gap-6 mt-4">
          {/* Portrait Image */}
          <div className="relative group">
            {pinnedPortrait.imageUrl ? (
              <div className="w-full md:w-64 aspect-square rounded-xl overflow-hidden shadow-lg">
                <img
                  src={pinnedPortrait.imageUrl}
                  alt={displayTagline}
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover transition-transform group-hover:scale-105"
                  onError={(e) => {
                    // Hide broken image and show placeholder
                    const target = e.target as HTMLImageElement;
                    target.style.display = 'none';
                    target.parentElement?.classList.add('bg-base-300', 'flex', 'items-center', 'justify-center');
                  }}
                />
              </div>
            ) : (
              <div className="w-full md:w-64 aspect-square rounded-xl bg-base-300 flex items-center justify-center">
                <Image className="w-16 h-16 text-base-content/30" />
              </div>
            )}

            {/* Image overlay actions */}
            {pinnedPortrait.imageUrl && (
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 rounded-xl">
                <button
                  onClick={handleDownload}
                  className="btn btn-circle btn-sm btn-ghost text-white"
                  title="Download"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  onClick={handleCopyUrl}
                  className="btn btn-circle btn-sm btn-ghost text-white"
                  title="Copy URL"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <a
                  href={pinnedPortrait.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-circle btn-sm btn-ghost text-white"
                  title="Open in new tab"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>

          {/* Portrait Info */}
          <div className="flex-1 flex flex-col justify-center">
            <p className="text-lg md:text-xl font-medium leading-relaxed">
              "{displayTagline}"
            </p>
            <div className="mt-4 text-sm text-base-content/50">
              {isZh ? "创建于" : "Created"} {new Date(pinnedPortrait.createdAt).toLocaleDateString(isZh ? "zh-CN" : "en-US")}
            </div>

            {/* Action buttons for mobile */}
            <div className="flex gap-2 mt-4 md:hidden">
              {pinnedPortrait.imageUrl && (
                <>
                  <button
                    onClick={handleDownload}
                    className="btn btn-outline btn-sm flex-1"
                  >
                    <Download className="w-4 h-4" />
                    Download
                  </button>
                  <button
                    onClick={handleCopyUrl}
                    className="btn btn-outline btn-sm flex-1"
                  >
                    <Copy className="w-4 h-4" />
                    Copy URL
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

