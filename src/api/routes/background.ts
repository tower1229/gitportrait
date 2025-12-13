import { Hono } from "hono";
import { authMiddleware, optionalAuthMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";
import { errorResponse, HttpStatus } from "../utils/response";

const background = new Hono<{ Bindings: Bindings }>();

// Development mock gradient colors
const DEV_GRADIENTS = [
  { start: "#667eea", end: "#764ba2" }, // Blue-purple
  { start: "#f093fb", end: "#f5576c" }, // Pink-red
  { start: "#4facfe", end: "#00f2fe" }, // Blue
  { start: "#a8edea", end: "#fed6e3" }, // Teal-pink
  { start: "#43e97b", end: "#38f9d7" }, // Green
  { start: "#6a11cb", end: "#2575fc" }, // Purple-blue
  { start: "#ff0844", end: "#ffb199" }, // Red-orange
  { start: "#00c6fb", end: "#005bea" }, // Light-dark blue
];

// Generate SVG mock image
function generateMockImage(imageId: string): string {
  const hash = imageId.split("").reduce((a, b) => {
    a = ((a << 5) - a + b.charCodeAt(0)) & 0xffffffff;
    return a;
  }, 0);

  const gradientIndex = Math.abs(hash) % DEV_GRADIENTS.length;
  const gradient = DEV_GRADIENTS[gradientIndex];

  // Generate random patterns
  const patterns: string[] = [];
  const count = 5 + (Math.abs(hash) % 3);
  for (let i = 0; i < count; i++) {
    const x = Math.abs(hash * (i + 1)) % 1920;
    const y = Math.abs(hash * (i + 2)) % 1080;
    const size = 20 + (Math.abs(hash * (i + 3)) % 60);
    const opacity = 0.05 + (Math.abs(hash * (i + 4)) % 10) / 100;
    patterns.push(
      `<circle cx="${x}" cy="${y}" r="${size}" fill="rgba(255,255,255,${opacity})" />`
    );
  }

  return `
    <svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color:${
            gradient.start
          };stop-opacity:1" />
          <stop offset="100%" style="stop-color:${
            gradient.end
          };stop-opacity:1" />
        </linearGradient>
        <radialGradient id="radial1" cx="50%" cy="50%" r="50%">
          <stop offset="0%" style="stop-color:rgba(255,255,255,0.1);stop-opacity:1" />
          <stop offset="100%" style="stop-color:rgba(255,255,255,0);stop-opacity:1" />
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#grad1)" />
      ${patterns.join("")}
      <circle cx="960" cy="540" r="400" fill="url(#radial1)" />
      <text x="50%" y="40%" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="72" font-weight="bold">
        GitPortrait
      </text>
      <text x="50%" y="52%" text-anchor="middle" fill="rgba(255,255,255,0.9)" font-family="Arial, sans-serif" font-size="32">
        Development Background
      </text>
      <text x="50%" y="65%" text-anchor="middle" fill="rgba(255,255,255,0.7)" font-family="Arial, sans-serif" font-size="18">
        Image ID: ${imageId.substring(0, 8)}...
      </text>
      <circle cx="200" cy="200" r="50" fill="rgba(255,255,255,0.1)" />
      <circle cx="1720" cy="880" r="80" fill="rgba(255,255,255,0.08)" />
      <circle cx="150" cy="800" r="40" fill="rgba(255,255,255,0.12)" />
    </svg>
  `.trim();
}

// GET /api/background - Get random or specific background image (public)
background.get("/", optionalAuthMiddleware, async (c) => {
  const backgroundIdParam = c.req.query("backgroundId");
  // If backgroundId starts with 'refresh-', treat as request for new random background
  const isRefreshRequest = backgroundIdParam?.startsWith("refresh-");
  const backgroundId = isRefreshRequest ? undefined : backgroundIdParam;
  const imageId = backgroundId || crypto.randomUUID().slice(0, 8);

  try {
    // Check if we have R2 access and a stored image (skip for refresh requests)
    if (backgroundId && !isRefreshRequest && c.env.R2) {
      const r2Key = `images/${backgroundId}`;
      const object = await c.env.R2.get(r2Key);

      if (object) {
        // Return image from R2 with proper headers
        const headers = new Headers();
        headers.set(
          "Content-Type",
          object.httpMetadata?.contentType || "image/jpeg"
        );
        headers.set(
          "Cache-Control",
          "public, max-age=3600, stale-while-revalidate=1800"
        );
        headers.set("Image-Id", backgroundId);

        return new Response(object.body, { headers });
      }
    }

    // For development or when R2 image not found, return SVG mock
    const svg = generateMockImage(imageId);

    return new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=300",
        "Image-Id": imageId,
      },
    });
  } catch (error) {
    console.error("Error fetching background:", error);

    // Fallback to mock image
    const svg = generateMockImage(imageId);
    return new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control": "public, max-age=60",
        "Image-Id": imageId,
      },
    });
  }
});

// GET /api/background/proxy - Development proxy for R2 images
background.get("/proxy", async (c) => {
  const imageId = c.req.query("imageId");
  const r2Url = c.req.query("r2Url");

  if (!imageId || !r2Url) {
    return errorResponse(c, HttpStatus.BAD_REQUEST, "Missing imageId or r2Url");
  }

  try {
    const response = await fetch(decodeURIComponent(r2Url));
    if (!response.ok) {
      // Return mock if R2 fetch fails
      const svg = generateMockImage(imageId);
      return new Response(svg, {
        headers: {
          "Content-Type": "image/svg+xml",
          "Image-Id": imageId,
        },
      });
    }

    const buffer = await response.arrayBuffer();
    const contentType = response.headers.get("content-type") || "image/jpeg";

    return new Response(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600",
        "Image-Id": imageId,
      },
    });
  } catch (error) {
    console.error("Error proxying image:", error);
    const svg = generateMockImage(imageId);
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml",
        "Image-Id": imageId,
      },
    });
  }
});

// Protected routes for managing backgrounds
background.use("/upload/*", authMiddleware);
background.use("/delete/*", authMiddleware);

// GET /api/background/list - List user's background images (requires auth)
background.get("/list", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  // TODO: Implement R2 listing when full migration is complete
  return c.json({
    success: true,
    backgrounds: [],
    message: "Background list - Use presets or default backgrounds",
  });
});

// POST /api/background/upload - Upload a new background image
background.post("/upload", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  try {
    const formData = await c.req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return errorResponse(c, HttpStatus.BAD_REQUEST, "No file provided");
    }

    // TODO: Implement R2 upload when full migration is complete
    return c.json({
      success: false,
      message: "Background upload - Coming soon",
    });
  } catch (error) {
    return errorResponse(c, HttpStatus.INTERNAL_SERVER_ERROR, "Upload failed");
  }
});

// DELETE /api/background/:id - Delete a background image
background.delete("/:id", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const { id } = c.req.param();

  // TODO: Implement R2 delete when full migration is complete
  return c.json({ success: true, message: "Delete - Coming soon" });
});

// GET /api/background/presets - Get preset background images
background.get("/presets", async (c) => {
  return c.json({
    presets: [
      { id: "gradient-1", name: "Ocean Blue" },
      { id: "gradient-2", name: "Sunset Orange" },
      { id: "gradient-3", name: "Forest Green" },
      { id: "gradient-4", name: "Royal Purple" },
    ],
  });
});

export { background };
