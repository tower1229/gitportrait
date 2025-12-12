import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const ai = new Hono<{ Bindings: Bindings }>();

// GET /api/ai/stream - Stream AI description generation (also supports POST)
ai.get("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  return streamSSE(c, async (stream) => {
    try {
      await stream.writeSSE({
        event: "start",
        data: JSON.stringify({ userId: user.id }),
      });

      await stream.writeSSE({
        event: "complete",
        data: JSON.stringify({
          description: "This is a placeholder AI-generated description.",
        }),
      });
    } catch (error) {
      await stream.writeSSE({
        event: "error",
        data: JSON.stringify({ error: "Generation failed" }),
      });
    }
  });
});

// POST /api/ai/stream - Stream AI description generation (with options)
ai.post("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    style?: string;
    forceRegenerate?: boolean;
  }>();

  return streamSSE(c, async (stream) => {
    try {
      // Send start event
      await stream.writeSSE({
        event: "start",
        data: JSON.stringify({ userId: user.id, style: body.style }),
      });

      // TODO: Implement actual AI generation
      // const generator = new ModularAIGenerator(c.env);
      // for await (const event of generator.generate(user.id, body)) {
      //   await stream.writeSSE({ event: event.type, data: JSON.stringify(event.data) });
      // }

      // Placeholder progress events
      await stream.writeSSE({
        event: "progress",
        data: JSON.stringify({ step: "analyzing", progress: 25 }),
      });

      await new Promise((resolve) => setTimeout(resolve, 500));

      await stream.writeSSE({
        event: "progress",
        data: JSON.stringify({ step: "generating", progress: 75 }),
      });

      await new Promise((resolve) => setTimeout(resolve, 500));

      // Send completion
      await stream.writeSSE({
        event: "complete",
        data: JSON.stringify({
          description: "This is a placeholder AI-generated description.",
          style: body.style || "default",
        }),
      });
    } catch (error) {
      await stream.writeSSE({
        event: "error",
        data: JSON.stringify({ error: "Generation failed" }),
      });
    }
  });
});

// GET /api/ai/description - Get current AI description
ai.get("/description", authMiddleware, async (c) => {
  const { user } = c.get("auth");

  // TODO: Fetch from database
  return c.json({
    description: null,
    generatedAt: null,
    style: null,
    message: "AI description fetch - Implementation pending",
  });
});

// POST /api/ai/description/custom - Save custom description
ai.post("/description/custom", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{ description: string }>();

  // TODO: Save to database
  return c.json({
    success: true,
    description: body.description,
  });
});

export { ai };
