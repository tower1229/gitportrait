/**
 * Dynamic Cover Rendering Service
 *
 * Uses Cloudflare Browser Rendering to generate PNG screenshots
 * of git-card templates for dynamic cover images.
 */

import puppeteer from "@cloudflare/puppeteer";
import type { R2BucketLike } from "@/shared/types/platform/bindings";

export interface RenderingServiceConfig {
  appUrl: string;
  r2PublicUrl: string;
}

export interface RenderingResult {
  success: boolean;
  imageUrl?: string;
  error?: string;
}

/**
 * Create rendering service
 */
export function createRenderingService(
  browserBinding: unknown, // Browser binding from env.BROWSER
  r2: R2BucketLike,
  config: RenderingServiceConfig
) {
  return {
    /**
     * Render a share link as PNG image
     *
     * @param linkToken - Share link token
     * @param userId - User ID for R2 path
     * @returns Rendering result with image URL
     */
    async renderShareLink(
      linkToken: string,
      userId: string
    ): Promise<RenderingResult> {
      let browserInstance: Awaited<ReturnType<typeof puppeteer.launch>> | null =
        null;
      let page: Awaited<
        ReturnType<
          NonNullable<Awaited<ReturnType<typeof puppeteer.launch>>>["newPage"]
        >
      > | null = null;

      try {
        // Launch browser using @cloudflare/puppeteer
        // Check if browser binding exists
        if (!browserBinding) {
          throw new Error(
            "Browser Rendering binding is not available. Make sure you're using --remote flag with wrangler dev."
          );
        }

        // Use puppeteer.launch with the browser binding
        // According to Cloudflare docs: puppeteer.launch(env.BROWSER)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        browserInstance = await puppeteer.launch(browserBinding as any);

        if (!browserInstance) {
          throw new Error("Failed to launch browser instance");
        }

        page = await browserInstance.newPage();

        // Set viewport to 1080px width (as per PRD)
        await page.setViewport({
          width: 1080,
          height: 1600, // Initial height, fullPage will capture actual content
          deviceScaleFactor: 2, // High DPI for better quality
        });

        // Build share URL with hideBanner parameter
        const shareUrl = `${config.appUrl}/shared/${linkToken}?hideBanner=true`;

        // Navigate to share link
        // networkidle0: 500ms内无网络请求即认为加载完成
        // timeout: 25秒（为 waitUntil 30s 限制留 5s 冗余）
        await page.goto(shareUrl, {
          waitUntil: "networkidle0",
          timeout: 25000,
        });

        // Additional wait to ensure React components and animations complete
        // Use setTimeout wrapped in Promise instead of waitForTimeout
        await new Promise((resolve) => setTimeout(resolve, 500));

        // Take screenshot with fullPage option
        // fullPage: true automatically captures complete page content
        const screenshot = await page.screenshot({
          type: "png",
          fullPage: true,
        });

        // Upload to R2
        // Fixed path per user: dynamic-covers/${userId}/cover.png
        // This automatically overwrites old images
        const r2Key = `dynamic-covers/${userId}/cover.png`;
        await r2.put(r2Key, screenshot, {
          httpMetadata: {
            contentType: "image/png",
            cacheControl: "public, max-age=3600",
          },
        });

        // Generate versioned URL to avoid browser cache issues
        // Frontend will use this URL directly
        const imageUrl = `${config.r2PublicUrl}/${r2Key}?v=${Date.now()}`;

        return {
          success: true,
          imageUrl,
        };
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        console.error("[RenderingService] Render failed:", errorMessage);

        return {
          success: false,
          error: errorMessage,
        };
      } finally {
        // Cleanup: close page and browser
        try {
          if (page) {
            await page.close();
          }
          if (browserInstance) {
            await browserInstance.close();
          }
        } catch (cleanupError) {
          console.error(
            "[RenderingService] Cleanup error:",
            cleanupError instanceof Error
              ? cleanupError.message
              : String(cleanupError)
          );
        }
      }
    },
  };
}
