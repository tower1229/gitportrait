import { and, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type {
  AnalysisDetailResponse,
  AnalysisResult,
  AnalysisStatus,
} from "@/shared/types/ai/analysis";
import { aiAnalyses } from "../db/schema";

// Shared cards only need stored results, without constructing a generation pipeline.
export async function readAnalysisDetail(
  db: Pick<DrizzleD1Database, "select">,
  userId: string,
  analysisId?: string
): Promise<AnalysisDetailResponse | null> {
  const [analysis] = await db
    .select()
    .from(aiAnalyses)
    .where(
      and(
        eq(aiAnalyses.userId, userId),
        analysisId ? eq(aiAnalyses.id, analysisId) : undefined
      )
    )
    .orderBy(desc(aiAnalyses.createdAt))
    .limit(1);

  if (!analysis) return null;

  let result: AnalysisResult | null = null;
  if (analysis.status === "done" && analysis.finalText) {
    try {
      const items = JSON.parse(analysis.analyzerOutput || "[]");
      result = {
        analyzerOutput: Array.isArray(items) ? items : [],
        insightText: analysis.insightText || "",
        portraitText: analysis.portraitText || "",
        writerText: analysis.writerText || "",
        finalText: analysis.finalText,
        pipelineVersion: analysis.pipelineVersion || "",
        processingTime: analysis.processingTime || 0,
        analysisDataVersion: analysis.analysisDataVersion || null,
      };
    } catch {
      console.warn("[Analysis] Could not parse stored analyzer output");
    }
  }

  return {
    id: analysis.id,
    status: analysis.status as AnalysisStatus,
    result,
    error: analysis.errorMessage || undefined,
    createdAt: analysis.createdAt,
    updatedAt: analysis.updatedAt,
  };
}
