import { Hono } from "hono";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const background = new Hono<{ Bindings: Bindings }>();

// All background routes require authentication
background.use("/*", authMiddleware);

// GET /api/background - List user's background images
background.get("/", async (c) => {
  const { user } = c.get("auth");
  
  // TODO: Implement R2 listing
  // const r2 = new R2Service(c.env.R2);
  // const backgrounds = await r2.listUserBackgrounds(user.id);
  
  return c.json({
    backgrounds: [],
    message: "Background list API - Implementation pending",
  });
});

// POST /api/background - Upload a new background image
background.post("/", async (c) => {
  const { user } = c.get("auth");
  
  try {
    const formData = await c.req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return c.json({ error: "No file provided" }, 400);
    }

    // TODO: Implement R2 upload
    // const r2 = new R2Service(c.env.R2);
    // const result = await r2.uploadBackground(user.id, file);

    return c.json({
      success: true,
      message: "Background upload API - Implementation pending",
    });
  } catch (error) {
    return c.json({ error: "Upload failed" }, 500);
  }
});

// DELETE /api/background/:id - Delete a background image
background.delete("/:id", async (c) => {
  const { user } = c.get("auth");
  const { id } = c.req.param();

  // TODO: Implement R2 delete
  // const r2 = new R2Service(c.env.R2);
  // await r2.deleteBackground(user.id, id);

  return c.json({ success: true });
});

// GET /api/background/presets - Get preset background images
background.get("/presets", async (c) => {
  return c.json({
    presets: [
      { id: "gradient-1", url: "/images/presets/gradient-1.jpg" },
      { id: "gradient-2", url: "/images/presets/gradient-2.jpg" },
    ],
  });
});

export { background };
