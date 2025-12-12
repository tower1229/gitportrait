import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { authMiddleware } from "../middleware/auth";
import type { Bindings } from "../../worker/index";

const ai = new Hono<{ Bindings: Bindings }>();

// SSE Event types matching client expectations
interface SSEEvent {
  type:
    | "stage_start"
    | "stage_progress"
    | "stage_complete"
    | "content_chunk"
    | "complete"
    | "error";
  stage: string;
  data: {
    content?: string;
    progress?: number;
    metadata?: Record<string, unknown>;
    error?: string;
  };
  timestamp: number;
  sessionId: string;
}

// Helper to create SSE event
function createSSEEvent(
  type: SSEEvent["type"],
  stage: string,
  data: SSEEvent["data"],
  sessionId: string
): SSEEvent {
  return {
    type,
    stage,
    data,
    timestamp: Date.now(),
    sessionId,
  };
}

// GET /api/ai/stream - Stream AI description generation (also supports POST)
ai.get("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const sessionId = crypto.randomUUID();

  return streamSSE(c, async (stream) => {
    try {
      // Stage: Initialize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_start",
            "initialize",
            { progress: 0 },
            sessionId
          )
        ),
      });

      // Stage: Analyze
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "analyzer", { progress: 10 }, sessionId)
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "analyzer",
            { progress: 40, metadata: { analyzed: true } },
            sessionId
          )
        ),
      });

      // Stage: Generate
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "writer", { progress: 50 }, sessionId)
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "content_chunk",
            "writer",
            { content: "This is a placeholder ", progress: 60 },
            sessionId
          )
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "content_chunk",
            "writer",
            { content: "AI-generated description.", progress: 80 },
            sessionId
          )
        ),
      });

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "writer",
            { progress: 90 },
            sessionId
          )
        ),
      });

      // Complete
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "complete",
            "done",
            {
              content: "This is a placeholder AI-generated description.",
              progress: 100,
            },
            sessionId
          )
        ),
      });

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "error",
            "error",
            { error: "Generation failed", progress: 0 },
            sessionId
          )
        ),
      });
    }
  });
});

// POST /api/ai/stream - Stream AI description generation (with options)
ai.post("/stream", authMiddleware, async (c) => {
  const { user } = c.get("auth");
  const body = await c.req.json<{
    sessionId?: string;
    githubData?: unknown;
    githubExtendedData?: unknown;
    style?: string;
    forceRegenerate?: boolean;
    options?: {
      optimizationEnabled?: boolean;
      enableStreaming?: boolean;
      unifiedLogging?: boolean;
    };
  }>();

  const sessionId = body.sessionId || crypto.randomUUID();

  return streamSSE(c, async (stream) => {
    try {
      // Stage: Initialize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_start",
            "initialize",
            { progress: 0, metadata: { userId: user.id, style: body.style } },
            sessionId
          )
        ),
      });

      // Stage: Analyzer
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "analyzer", { progress: 10 }, sessionId)
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_progress",
            "analyzer",
            { progress: 25 },
            sessionId
          )
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "analyzer",
            {
              progress: 40,
              metadata: {
                codeArchitect: { score: 75, percentage: 75 },
                communityBuilder: { score: 60, percentage: 60 },
              },
            },
            sessionId
          )
        ),
      });

      // Stage: Writer
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "writer", { progress: 50 }, sessionId)
        ),
      });

      await new Promise((resolve) => setTimeout(resolve, 200));

      // Content chunks
      const chunks = [
        "This developer ",
        "demonstrates strong ",
        "technical expertise ",
        "with a passion for ",
        "open source contribution.",
      ];

      let progress = 55;
      for (const chunk of chunks) {
        await stream.writeSSE({
          data: JSON.stringify(
            createSSEEvent(
              "content_chunk",
              "writer",
              { content: chunk, progress },
              sessionId
            )
          ),
        });
        progress += 8;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "stage_complete",
            "writer",
            { progress: 90 },
            sessionId
          )
        ),
      });

      // Stage: Finalize
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent("stage_start", "finalize", { progress: 95 }, sessionId)
        ),
      });

      const finalDescription =
        "This developer demonstrates strong technical expertise with a passion for open source contribution.";

      // Complete event
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "complete",
            "done",
            {
              content: finalDescription,
              progress: 100,
              metadata: {
                generatedAt: Date.now(),
                style: body.style || "default",
              },
            },
            sessionId
          )
        ),
      });

      await stream.writeSSE({ data: "[DONE]" });
    } catch (error) {
      console.error("AI stream error:", error);
      await stream.writeSSE({
        data: JSON.stringify(
          createSSEEvent(
            "error",
            "error",
            {
              error:
                error instanceof Error ? error.message : "Generation failed",
              progress: 0,
            },
            sessionId
          )
        ),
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
