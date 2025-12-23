/**
 * Personality Analysis - README Extractor
 *
 * 从 extendedData 中提取高质量的 README 内容用于人格分析
 */

import type { GitHubExtendedData } from "@/shared/types/core";

/**
 * 提取前 5 份高质量的 README 内容
 *
 * @param extendedData - GitHub 扩展数据
 * @returns 解码后的 README 内容字符串数组（最多 5 份）
 */
export function extractTopReadmes(
  extendedData: GitHubExtendedData
): string[] {
  const { readmes, popularRepositories } = extendedData;

  if (!readmes || readmes.length === 0) {
    return [];
  }

  // 创建仓库映射，方便快速查找
  const repoMap = new Map<string, number>();
  for (const repo of popularRepositories || []) {
    // 优先使用 fullName，失败则使用 name
    repoMap.set(repo.fullName, repo.stargazersCount);
    if (repo.fullName !== repo.name) {
      repoMap.set(repo.name, repo.stargazersCount);
    }
  }

  // 处理每个 README，关联 star 数并解码内容
  const readmesWithStars: Array<{ content: string; stars: number }> = [];

  for (const readme of readmes) {
    try {
      // Base64 解码 README 内容
      const decodedContent = Buffer.from(readme.content, "base64").toString(
        "utf-8"
      );

      // 过滤条件：内容长度 >= 100 字符
      if (decodedContent.length < 100) {
        continue;
      }

      // 获取匹配仓库的 star 数
      const stars =
        repoMap.get(readme.repository) ??
        repoMap.get(readme.repository.split("/").pop() || "") ??
        0;

      readmesWithStars.push({ content: decodedContent, stars });
    } catch (error) {
      // Base64 解码失败，跳过该 README
      console.warn(
        `Failed to decode README for repository ${readme.repository}:`,
        error
      );
      continue;
    }
  }

  // 按 star 数降序排序
  readmesWithStars.sort((a, b) => b.stars - a.stars);

  // 选择前 5 份，如果不足 5 份则返回所有符合条件的 README
  return readmesWithStars.slice(0, 5).map((item) => item.content);
}

