import { useState, useCallback } from "react";

interface AIStreamProgress {
  step: string;
  progress: number;
}

interface AIStreamResult {
  description: string;
  style: string;
}

interface UseAIStreamOptions {
  style?: string;
  forceRegenerate?: boolean;
}

export function useAIStream() {
  const [isStreaming, setIsStreaming] = useState(false);
  const [progress, setProgress] = useState<AIStreamProgress | null>(null);
  const [result, setResult] = useState<AIStreamResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generate = useCallback(async (options: UseAIStreamOptions = {}) => {
    setIsStreaming(true);
    setProgress(null);
    setResult(null);
    setError(null);

    try {
      const response = await fetch("/api/ai/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(options),
      });

      if (!response.ok) {
        throw new Error("Failed to start AI generation");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response body");
      }

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("event:")) {
            const eventType = line.slice(6).trim();
            continue;
          }
          if (line.startsWith("data:")) {
            try {
              const data = JSON.parse(line.slice(5).trim());
              if (data.progress !== undefined) {
                setProgress({ step: data.step, progress: data.progress });
              }
              if (data.description) {
                setResult({ description: data.description, style: data.style });
              }
              if (data.error) {
                setError(data.error);
              }
            } catch {
              // Ignore parse errors
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsStreaming(false);
    }
  }, []);

  return {
    generate,
    isStreaming,
    progress,
    result,
    error,
  };
}
