import { z } from "zod";

/**
 * AnalyzerOutput JSON Schema 定义
 * 用于 Doubao 官方结构化输出 API
 */
export const AnalyzerOutputSchema = z.object({
  status: z.enum(["success", "error"]),
  content: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      source: z.string(),
      usedLLM: z.boolean(),
      rawData: z.record(z.string(), z.any()),
      metadata: z.object({
        processingTime: z.number(),
        dataCompleteness: z.number(),
      }),
    })
  ),
  processing_time: z.number().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

/**
 * AnalyzerOutput 响应格式配置
 */
export const AnalyzerResponseFormat = {
  type: "json_object" as const,
  json_schema: {
    name: "analyzer_output",
    schema: AnalyzerOutputSchema,
    strict: true,
  },
};
