
import { Github } from "lucide-react";
import Qrcode from "qrcode";
import { cn } from "@/lib/utils";
import { AnimatedGradientText } from "@/components/magicui/animated-gradient-text";
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { BlurFade } from "./blur-fade";
import { useShareLinksStore } from "@/stores";

export interface FooterProps {
  showQrcode?: boolean;
  showStyle?: 1 | 2;
  templateType?: string;
}

export function Footer({ showQrcode = false, showStyle = 1, templateType = "contribute" }: FooterProps) {
  const qrCodeGeneratedRef = useRef(false);

  // Use Zustand store for share link state - per template
  const getShareLink = useShareLinksStore((state) => state.getShareLink);
  const shareLink = getShareLink(templateType);

  // Derive footer static link from current URL (without query params)
  const footerStaticLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    if (window.location.pathname.indexOf("/shared/") === 0) {
      // Remove query parameters from URL for QR code
      return `${window.location.origin}${window.location.pathname}`;
    }
    return "";
  }, []);

  useEffect(() => {
    console.log("Footer shareLink:", shareLink);
  }, [shareLink]);

  const footerLinks = [
    { name: "Generate", href: "#themes" },
    { name: "About", href: "/about" },
    { name: "GitHub", href: "https://github.com/tower1229/gitportrait" },
    {
      name: "Support",
      href: "https://github.com/tower1229/GitPortrait-Community/issues",
    },
  ];

  useEffect(() => {
    // Only generate when QR code is needed and Canvas element exists
    if (showQrcode && !qrCodeGeneratedRef.current) {
      const canvasElement = document.getElementById("footer-qr-canvas");
      if (!canvasElement) {
        console.error("No canvas element found");
        return;
      }

      if (shareLink?.shareLink || footerStaticLink) {
        try {
          // Remove query parameters from URL for QR code
          const urlToEncode = shareLink?.shareLink || footerStaticLink;
          const urlWithoutParams = urlToEncode.includes("?")
            ? urlToEncode.split("?")[0]
            : urlToEncode;

          Qrcode.toCanvas(
            canvasElement,
            urlWithoutParams,
            {
              margin: 2,
              width: 100,
            }
          );
          qrCodeGeneratedRef.current = true;
        } catch (error) {
          console.error("Failed to generate QR code:", error);
        }
      }
    }
  }, [showQrcode, shareLink, footerStaticLink]);

  if (showQrcode) {
    // showStyle
    const showStyles = {
      1: "z-10 flex min-h-40 flex-col items-center justify-center gap-4 p-4 mt-10 relative",
      2: "z-10 flex items-center gap-4 p-4 flex-row-reverse relative min-h-[100px]",
    };

    return (
      <div className={showStyles[showStyle]}>
        <canvas id="footer-qr-canvas" className="w-[100px]"></canvas>

        <Link to="/" className={showStyle === 2 ? "flex-1" : ""}>
          <div className="group relative mx-auto bg-base-100/70 inline-flex items-center justify-center rounded-full px-4 py-1.5 shadow-[inset_0_-8px_10px_#8fdfff1f] transition-shadow duration-500 ease-out hover:shadow-[inset_0_-5px_10px_#8fdfff3f] ">
            <span
              className={cn(
                "absolute inset-0 block h-full w-full animate-gradient rounded-[inherit] bg-gradient-to-r from-[#ffaa40]/50 via-[#9c40ff]/50 to-[#ffaa40]/50 bg-[length:300%_100%] p-[1px]"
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
            <Github size={20} />
            <hr className="bg-gray-300 h-4 mx-2 w-px shrink-0" />{" "}
            <AnimatedGradientText className="text-sm font-medium">
              <span
                className={cn(
                  `inline animate-gradient bg-linear-to-r from-primary via-primary-focus to-primary bg-[length:var(--bg-size)_100%] bg-clip-text text-transparent`
                )}
              >
                GitPortrait
              </span>
            </AnimatedGradientText>
          </div>
          {showStyle === 2 && (
            <div className="mt-2 text-sm">
              Create your developer portrait with data and AI
            </div>
          )}
        </Link>
      </div>
    );
  }

  return (
    <footer className="border-t bg-base-200 border-base-300">
      <div className="container mx-auto py-8 px-4">
        {/* Main Footer Content */}
        <BlurFade delay={100}>
          <div className="flex flex-col items-center text-center space-y-6">
            {/* Logo and Brand */}
            <Link to="/" className="flex gap-2 items-center">
              <img
                src="/logo.png"
                alt="Logo"
                width={32}
                height={32}
                className="object-cover"
              />
            </Link>

            {/* Description */}
            <p className="text-base-content/70 max-w-md">
              Create Beautiful GitHub Profile Cards
            </p>

            {/* Navigation Links */}
            <div className="flex flex-wrap justify-center gap-6 text-sm">
              {footerLinks.map((link, index) => (
                <a
                  key={index}
                  href={link.href}
                  target={link.href.startsWith("http") ? "_blank" : "_self"}
                  className="text-base-content/70 hover:text-base-content transition-colors"
                >
                  {link.name}
                </a>
              ))}
            </div>
          </div>
        </BlurFade>

        {/* Bottom Section */}
        <BlurFade delay={300}>
          <div className="mt-8">
            {/* Copyright - subtle */}
            <div className="flex justify-center">
              <p className="text-xs text-base-content/50">
                &copy; {new Date().getFullYear()} GitPortrait. All rights
                reserved.
              </p>
            </div>
            {/* Made with love message - prominent */}
            <div className="flex justify-center mt-4">
              <div className="group relative mx-auto flex items-center justify-center rounded-full px-4 py-1.5 shadow-[inset_0_-8px_10px_#8fdfff1f] transition-shadow duration-500 ease-out hover:shadow-[inset_0_-5px_10px_#8fdfff3f] ">
                <span
                  className={cn(
                    "absolute inset-0 block h-full w-full animate-gradient rounded-[inherit] bg-gradient-to-r from-[#ffaa40]/50 via-[#9c40ff]/50 to-[#ffaa40]/50 bg-[length:300%_100%] p-[1px]"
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
                <AnimatedGradientText className="text-sm font-medium">
                  Made with ❤️ for the GitHub community
                </AnimatedGradientText>
              </div>
            </div>
          </div>
        </BlurFade>
      </div>
    </footer>
  );
}
