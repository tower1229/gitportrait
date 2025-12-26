#!/usr/bin/env npx tsx
/**
 * Query User Recent Repositories
 *
 * 查询指定用户 ID 的最近仓库列表
 */

import { execSync } from "child_process";

const DB_NAME = "github-card-db";

function execD1(command: string): string {
  try {
    return execSync(
      `npx wrangler d1 execute ${DB_NAME} --local --command "${command}" --json`,
      { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
    );
  } catch (error: any) {
    return error.stdout || "";
  }
}

function log(message: string, type: "info" | "success" | "warn" | "error" = "info") {
  const icons = {
    info: "ℹ️",
    success: "✅",
    warn: "⚠️",
    error: "❌",
  };
  console.log(`${icons[type]} ${message}`);
}

interface RepositoryDetailData {
  name: string;
  fullName: string;
  description: string;
  language: string;
  stargazersCount: number;
  forksCount: number;
  pushedAt: string;
  updatedAt: string;
}

async function main() {
  const userId = process.argv[2];

  if (!userId) {
    log("请提供用户 ID", "error");
    console.log("用法: npx tsx scripts/query-user-recent-repos.ts <user_id>");
    process.exit(1);
  }

  console.log(`\n🔍 查询用户 ${userId} 的最近仓库\n`);

  // 查询用户扩展数据
  log(`查询用户扩展数据...`);
  const result = execD1(
    `SELECT user_id, recent_repositories_data, popular_repositories_data,
     update_status, fetched_at, repositories_count
     FROM github_extended_datas
     WHERE user_id = '${userId}';`
  );

  try {
    const jsonResult = JSON.parse(result);
    if (!jsonResult || jsonResult.length === 0 || !jsonResult[0]?.results) {
      log("没有找到该用户的扩展数据记录", "warn");
      return;
    }

    const records = jsonResult[0].results;
    if (records.length === 0) {
      log("没有找到该用户的扩展数据记录", "warn");
      return;
    }

    const record = records[0];
    log(`找到用户数据`, "success");
    console.log(`  用户 ID: ${record.user_id}`);
    console.log(`  更新状态: ${record.update_status}`);
    console.log(`  获取时间: ${record.fetched_at ? new Date(record.fetched_at).toLocaleString() : "N/A"}`);
    console.log(`  仓库总数: ${record.repositories_count || 0}`);

    // 解析最近仓库数据
    console.log(`\n📦 最近仓库列表:`);
    if (!record.recent_repositories_data || record.recent_repositories_data === "null") {
      log("最近仓库数据为空", "warn");
    } else {
      try {
        const recentRepos: RepositoryDetailData[] = JSON.parse(record.recent_repositories_data);
        if (!Array.isArray(recentRepos) || recentRepos.length === 0) {
          log("最近仓库列表为空", "warn");
        } else {
          log(`找到 ${recentRepos.length} 个最近仓库`, "success");
          recentRepos.forEach((repo, index) => {
            console.log(`\n  ${index + 1}. ${repo.fullName || repo.name}`);
            console.log(`     描述: ${repo.description || "(无)"}`);
            console.log(`     语言: ${repo.language || "(无)"}`);
            console.log(`     Stars: ${repo.stargazersCount || 0}`);
            console.log(`     Forks: ${repo.forksCount || 0}`);
            console.log(`     最后推送: ${repo.pushedAt ? new Date(repo.pushedAt).toLocaleString() : "N/A"}`);
            console.log(`     更新时间: ${repo.updatedAt ? new Date(repo.updatedAt).toLocaleString() : "N/A"}`);
          });
        }
      } catch (error) {
        log(`解析最近仓库数据失败: ${error}`, "error");
        console.log(`原始数据: ${record.recent_repositories_data.substring(0, 200)}...`);
      }
    }

    // 解析热门仓库数据
    console.log(`\n⭐ 热门仓库列表:`);
    if (!record.popular_repositories_data || record.popular_repositories_data === "null") {
      log("热门仓库数据为空", "warn");
    } else {
      try {
        const popularRepos: RepositoryDetailData[] = JSON.parse(record.popular_repositories_data);
        if (!Array.isArray(popularRepos) || popularRepos.length === 0) {
          log("热门仓库列表为空", "warn");
        } else {
          log(`找到 ${popularRepos.length} 个热门仓库`, "success");
          popularRepos.forEach((repo, index) => {
            console.log(`\n  ${index + 1}. ${repo.fullName || repo.name}`);
            console.log(`     描述: ${repo.description || "(无)"}`);
            console.log(`     语言: ${repo.language || "(无)"}`);
            console.log(`     Stars: ${repo.stargazersCount || 0}`);
            console.log(`     Forks: ${repo.forksCount || 0}`);
            console.log(`     最后推送: ${repo.pushedAt ? new Date(repo.pushedAt).toLocaleString() : "N/A"}`);
            console.log(`     更新时间: ${repo.updatedAt ? new Date(repo.updatedAt).toLocaleString() : "N/A"}`);
          });
        }
      } catch (error) {
        log(`解析热门仓库数据失败: ${error}`, "error");
        console.log(`原始数据: ${record.popular_repositories_data.substring(0, 200)}...`);
      }
    }

  } catch (error) {
    log(`查询失败: ${error}`, "error");
    console.error(error);
  }
}

main().catch(console.error);

