/**
 * HTMLRewriter Meta Injector
 *
 * Cloudflare HTMLRewriter handler that injects OG/Twitter meta tags
 * into the <head> section of index.html for shared card pages.
 */

import type { ShareMeta } from "./share-meta-service";

/**
 * HTMLRewriter element handler for injecting meta tags into <head>
 */
export class MetaInjector implements HTMLRewriterElementContentHandlers {
  private meta: ShareMeta;
  private injected = false;

  constructor(meta: ShareMeta) {
    this.meta = meta;
  }

  /**
   * Called for each element matched by the selector
   */
  element(element: Element): void {
    // Only inject once, at the end of <head>
    if (this.injected) return;
    this.injected = true;

    // Escape HTML special characters to prevent XSS
    const escapeHtml = (str: string): string => {
      return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    };

    const { title, description, imageUrl, canonicalUrl } = this.meta;

    // Build meta tags HTML
    const metaTags = `
    <!-- OG Meta Tags (injected by Worker) -->
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="zh_CN" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(imageUrl)}" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:site_name" content="GitPortrait" />

    <!-- Twitter Card Meta Tags -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />

    <!-- Additional SEO -->
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
`;

    // Append meta tags before closing </head>
    element.append(metaTags, { html: true });
  }
}

/**
 * HTMLRewriter handler for updating <title> element
 */
export class TitleRewriter implements HTMLRewriterElementContentHandlers {
  private title: string;
  private replaced = false;

  constructor(title: string) {
    this.title = title;
  }

  /**
   * Called for text content within matched elements
   */
  text(text: Text): void {
    if (this.replaced) {
      // Remove any existing title text after first replacement
      text.remove();
      return;
    }

    // Replace the title text
    text.replace(this.title);
    this.replaced = true;
  }
}

