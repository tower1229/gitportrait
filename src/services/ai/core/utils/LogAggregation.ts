/**
 * 日志聚合模块
 * 负责日志的统计分析和建议生成
 */

import type { ModuleExecutionLog, LogAggregations } from "@/types";

export class LogAggregation {
  /**
   * 生成聚合统计
   */
  static generateAggregations(logs: ModuleExecutionLog[]): LogAggregations {
    const byModuleType: Record<string, any> = {};
    const byStatus: Record<string, number> = {
      running: 0,
      completed: 0,
      failed: 0,
      pending: 0,
      retrying: 0,
      timeout: 0,
      cancelled: 0,
    };
    const byErrorType: Record<string, number> = {};

    // 统计各模块类型
    const moduleTypes = Array.from(new Set(logs.map((l) => l.moduleType)));
    moduleTypes.forEach((moduleType) => {
      const moduleLogs = logs.filter((l) => l.moduleType === moduleType);
      const successCount = moduleLogs.filter(
        (l) => l.status === "completed"
      ).length;
      const totalProcessingTime = moduleLogs.reduce(
        (sum, l) => sum + (l.processingTime || 0),
        0
      );

      byModuleType[moduleType] = {
        totalExecutions: moduleLogs.length,
        successCount,
        failureCount: moduleLogs.length - successCount,
        successRate:
          moduleLogs.length > 0 ? successCount / moduleLogs.length : 0,
        averageProcessingTime:
          moduleLogs.length > 0 ? totalProcessingTime / moduleLogs.length : 0,
        totalProcessingTime,
      };
    });

    // 统计状态分布
    logs.forEach((log) => {
      byStatus[log.status as keyof typeof byStatus]++;
    });

    // 统计错误类型
    logs.forEach((log) => {
      if (log.error) {
        byErrorType[log.error.type] = (byErrorType[log.error.type] || 0) + 1;
      }
    });

    // 性能统计
    const processingTimes = logs
      .map((l) => l.processingTime)
      .filter(Boolean) as number[];
    const tokenCounts = logs
      .map((l) => l.metrics?.tokensUsed)
      .filter(Boolean) as number[];
    const confidenceScores = logs
      .map((l) => l.metrics?.confidence)
      .filter(Boolean) as number[];

    const performance = {
      averageProcessingTime: this.calculateAverage(processingTimes),
      medianProcessingTime: this.calculateMedian(processingTimes),
      totalTokensUsed: tokenCounts.reduce((sum, count) => sum + count, 0),
      averageConfidence: this.calculateAverage(confidenceScores),
    };

    return {
      byModuleType,
      byStatus,
      byErrorType,
      performance,
    };
  }

  /**
   * 生成建议
   */
  static generateRecommendations(logs: ModuleExecutionLog[]): string[] {
    const recommendations: string[] = [];
    const errorLogs = logs.filter((l) => l.error);
    const slowLogs = logs.filter((l) => (l.processingTime || 0) > 10000);

    if (errorLogs.length > 0) {
      recommendations.push(
        `发现 ${errorLogs.length} 个错误，建议检查模块配置和输入数据`
      );
    }

    if (slowLogs.length > 0) {
      recommendations.push(
        `发现 ${slowLogs.length} 个慢执行模块，建议优化处理逻辑或增加超时设置`
      );
    }

    const highTokenUsage = logs.filter(
      (l) => (l.metrics?.tokensUsed || 0) > 2000
    );
    if (highTokenUsage.length > 0) {
      recommendations.push(`发现高Token使用，建议优化提示词长度或调整模型参数`);
    }

    return recommendations;
  }

  /**
   * 计算平均值
   */
  private static calculateAverage(numbers: number[]): number {
    if (numbers.length === 0) return 0;
    return numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
  }

  /**
   * 计算中位数
   */
  private static calculateMedian(numbers: number[]): number {
    if (numbers.length === 0) return 0;
    const sorted = [...numbers].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];
  }
}
