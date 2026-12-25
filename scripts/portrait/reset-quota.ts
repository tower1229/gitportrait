import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const DEFAULT_DATABASE_NAME = "github-card-db";
export const DEFAULT_KV_BINDING = "KV";
export const GITHUB_USERNAME_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

export type ResetMode = "archive" | "delete";

export type ResetTarget =
  | { all: true }
  | { all: false; username: string };

export interface ResetQuotaOptions {
  target?: ResetTarget;
  mode: ResetMode;
  remote: boolean;
  dryRun: boolean;
  resetDailyCap: boolean;
  useEnvToken: boolean;
  dbOverride?: string;
  help: boolean;
}

export interface WranglerResources {
  databaseName: string;
  kvNamespaceId?: string;
  kvBinding: string;
}

export interface WranglerExecutionContext {
  bin: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  authMode: "oauth" | "env-or-default" | "local";
}

interface D1QueryResult<T> {
  results?: T[];
  success?: boolean;
  meta?: {
    changes?: number;
    changed_db?: boolean;
  };
}

interface UsageSummaryRow {
  id?: string;
  username?: string;
  total_rows: number;
  done_count: number;
  generating_count: number;
  archived_count: number;
}

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, "../..");

export function normalizeAndValidateUsername(raw: string): string {
  const normalized = raw.trim().replace(/^@+/, "");
  if (!GITHUB_USERNAME_REGEX.test(normalized)) {
    throw new Error(
      `无效的 GitHub 用户名：${raw}（仅允许字母、数字和连字符，长度 1-39，且不能以连字符开头或结尾）`,
    );
  }
  return normalized;
}

export function getUsageText(): string {
  return [
    "用法：",
    "  npm run portrait:reset-quota -- <github-username> [选项]",
    "  npm run portrait:reset-quota -- --user <github-username> [选项]",
    "  npm run portrait:reset-quota -- --all [选项]",
    "",
    "说明：",
    "  重置 D1 ai_portraits 表的生图次数限制。",
    "  默认以安全归档模式（status = 'archived'）操作生产环境（--remote），保留历史记录与 R2 旧图。",
    "",
    "选项：",
    "  -u, --user <name>   目标 GitHub 用户名（支持带 @ 前缀）",
    "  --all               重置所有用户的生图额度（与用户名互斥）",
    "  --delete            改为硬删除记录（后续孤儿清理任务会回收对应 R2 图片）",
    "  --local             操作本地 D1/KV（默认为生产环境 --remote）",
    "  --dry-run           仅查询并打印将执行的 SQL/KV 操作，不修改数据",
    "  --reset-daily-cap   同时删除今日 UTC 的全站 KV 计数 daily_cap:portrait:YYYY-MM-DD",
    "  --use-env-token     保留 CLOUDFLARE_API_TOKEN 并在项目目录执行 Wrangler",
    "  --db <name>         覆盖 D1 数据库名（默认从 wrangler.jsonc 读取）",
    "  -h, --help          显示此帮助信息",
    "",
    "示例：",
    "  npm run portrait:reset-quota -- tower1229 --dry-run",
    "  npm run portrait:reset-quota -- tower1229",
    "  npm run portrait:reset-quota -- tower1229 --reset-daily-cap",
    "  npm run portrait:reset-quota -- tower1229 --delete --dry-run",
    "  npm run portrait:reset-quota -- --all --dry-run",
  ].join("\n");
}

export function parseResetQuotaArgs(argv: string[]): ResetQuotaOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      user: { type: "string", short: "u" },
      all: { type: "boolean", default: false },
      delete: { type: "boolean", default: false },
      local: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "reset-daily-cap": { type: "boolean", default: false },
      "use-env-token": { type: "boolean", default: false },
      db: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    return {
      mode: values.delete ? "delete" : "archive",
      remote: !values.local,
      dryRun: Boolean(values["dry-run"]),
      resetDailyCap: Boolean(values["reset-daily-cap"]),
      useEnvToken: Boolean(values["use-env-token"]),
      dbOverride: values.db?.trim() || undefined,
      help: true,
    };
  }

  if (positionals.length > 1) {
    throw new Error(`最多只能指定一个位置参数（用户名），实际收到：${positionals.join(", ")}`);
  }

  if (values.user && positionals.length > 0) {
    throw new Error("不能同时使用 --user 和位置参数指定用户名。");
  }

  const rawUser = values.user ?? positionals[0];
  if (values.all && rawUser !== undefined) {
    throw new Error("--all 不能与指定用户名同时使用。");
  }

  if (!values.all && rawUser === undefined) {
    throw new Error(
      "请指定目标 GitHub 用户名，或显式传入 --all（使用 --help 查看用法）。",
    );
  }

  const target: ResetTarget = values.all
    ? { all: true }
    : { all: false, username: normalizeAndValidateUsername(rawUser!) };

  return {
    target,
    mode: values.delete ? "delete" : "archive",
    remote: !values.local,
    dryRun: Boolean(values["dry-run"]),
    resetDailyCap: Boolean(values["reset-daily-cap"]),
    useEnvToken: Boolean(values["use-env-token"]),
    dbOverride: values.db?.trim() || undefined,
    help: false,
  };
}

export function stripJsoncComments(raw: string): string {
  let out = "";
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      } else if (ch === "\n") {
        out += ch;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }

    out += ch;
  }

  return out;
}

export function readWranglerResources(configPath: string): WranglerResources {
  if (!existsSync(configPath)) {
    return {
      databaseName: DEFAULT_DATABASE_NAME,
      kvBinding: DEFAULT_KV_BINDING,
    };
  }

  const raw = readFileSync(configPath, "utf8");
  const parsed = JSON.parse(stripJsoncComments(raw)) as {
    d1_databases?: Array<{ database_name?: string }>;
    kv_namespaces?: Array<{ id?: string; binding?: string }>;
  };

  const databaseName =
    parsed.d1_databases?.[0]?.database_name?.trim() || DEFAULT_DATABASE_NAME;
  const kvNamespaceId = parsed.kv_namespaces?.[0]?.id?.trim() || undefined;
  const kvBinding =
    parsed.kv_namespaces?.[0]?.binding?.trim() || DEFAULT_KV_BINDING;

  return {
    databaseName,
    kvNamespaceId,
    kvBinding,
  };
}

export function findWranglerOAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string | undefined {
  const candidates = [
    join(home, "Library", "Preferences", ".wrangler", "config", "default.toml"),
    env.XDG_CONFIG_HOME
      ? join(env.XDG_CONFIG_HOME, ".wrangler", "config", "default.toml")
      : "",
    join(home, ".config", ".wrangler", "config", "default.toml"),
    join(home, ".wrangler", "config", "default.toml"),
  ].filter(Boolean);

  return candidates.find((p) => existsSync(p));
}

export function resolveWranglerExecutionContext(options: {
  remote: boolean;
  useEnvToken: boolean;
  repoRoot?: string;
  tmpDir?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  hasOAuthConfig?: boolean;
}): WranglerExecutionContext {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const tmpDir = options.tmpDir ?? tmpdir();
  const baseEnv = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const hasOAuthConfig =
    options.hasOAuthConfig ?? Boolean(findWranglerOAuthConfig(baseEnv));

  const binName = platform === "win32" ? "wrangler.cmd" : "wrangler";
  const localBin = join(repoRoot, "node_modules", ".bin", binName);
  const bin = existsSync(localBin) ? localBin : "wrangler";

  if (!options.remote) {
    return {
      bin,
      cwd: repoRoot,
      env: { ...baseEnv },
      authMode: "local",
    };
  }

  if (!options.useEnvToken && hasOAuthConfig) {
    const cleanEnv = { ...baseEnv };
    delete cleanEnv.CLOUDFLARE_API_TOKEN;
    return {
      bin,
      cwd: tmpDir,
      env: cleanEnv,
      authMode: "oauth",
    };
  }

  return {
    bin,
    cwd: repoRoot,
    env: { ...baseEnv },
    authMode: "env-or-default",
  };
}

export function buildUserLookupSql(username: string): string {
  const safe = normalizeAndValidateUsername(username);
  return `SELECT id, username FROM users WHERE lower(username) = lower('${safe}');`;
}

export function buildUsageSummarySql(target: ResetTarget): string {
  if (target.all) {
    return [
      "SELECT",
      "  COUNT(p.id) AS total_rows,",
      "  COALESCE(SUM(CASE WHEN p.status = 'done' THEN 1 ELSE 0 END), 0) AS done_count,",
      "  COALESCE(SUM(CASE WHEN p.status = 'generating_image' THEN 1 ELSE 0 END), 0) AS generating_count,",
      "  COALESCE(SUM(CASE WHEN p.status = 'archived' THEN 1 ELSE 0 END), 0) AS archived_count",
      "FROM ai_portraits p;",
    ].join(" ");
  }

  const safe = normalizeAndValidateUsername(target.username);
  return [
    "SELECT",
    "  u.id,",
    "  u.username,",
    "  COUNT(p.id) AS total_rows,",
    "  COALESCE(SUM(CASE WHEN p.status = 'done' THEN 1 ELSE 0 END), 0) AS done_count,",
    "  COALESCE(SUM(CASE WHEN p.status = 'generating_image' THEN 1 ELSE 0 END), 0) AS generating_count,",
    "  COALESCE(SUM(CASE WHEN p.status = 'archived' THEN 1 ELSE 0 END), 0) AS archived_count",
    "FROM users u",
    "LEFT JOIN ai_portraits p ON p.user_id = u.id",
    `WHERE lower(u.username) = lower('${safe}')`,
    "GROUP BY u.id, u.username;",
  ].join(" ");
}

export function buildResetSql(target: ResetTarget, mode: ResetMode): string {
  if (mode === "delete") {
    if (target.all) {
      return "DELETE FROM ai_portraits;";
    }
    const safe = normalizeAndValidateUsername(target.username);
    return `DELETE FROM ai_portraits WHERE user_id IN (SELECT id FROM users WHERE lower(username) = lower('${safe}'));`;
  }

  const updatedAtExpr = "CAST(unixepoch('now', 'subsec') * 1000 AS INTEGER)";
  if (target.all) {
    return `UPDATE ai_portraits SET status = 'archived', updated_at = ${updatedAtExpr} WHERE status IN ('done', 'generating_image');`;
  }
  const safe = normalizeAndValidateUsername(target.username);
  return `UPDATE ai_portraits SET status = 'archived', updated_at = ${updatedAtExpr} WHERE user_id IN (SELECT id FROM users WHERE lower(username) = lower('${safe}')) AND status IN ('done', 'generating_image');`;
}

export function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function parseWranglerJson<T>(rawStdout: string): D1QueryResult<T>[] {
  const trimmed = rawStdout.trim();
  const arrayStart = trimmed.indexOf("[");
  const jsonText = arrayStart >= 0 ? trimmed.slice(arrayStart) : trimmed;
  const parsed = JSON.parse(jsonText) as unknown;
  return Array.isArray(parsed) ? (parsed as D1QueryResult<T>[]) : [parsed as D1QueryResult<T>];
}

function runWrangler(ctx: WranglerExecutionContext, args: string[]): string {
  try {
    return execFileSync(ctx.bin, args, {
      cwd: ctx.cwd,
      env: ctx.env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    const detail = [err.stderr, err.stdout, err.message]
      .filter((s): s is string => Boolean(s && s.trim()))
      .join("\n")
      .trim();
    throw new Error(`Wrangler 命令执行失败：${detail}`, { cause: error });
  }
}

function executeD1Json<T>(
  ctx: WranglerExecutionContext,
  databaseName: string,
  remote: boolean,
  sql: string,
  withYes = false,
): D1QueryResult<T> {
  const args = [
    "d1",
    "execute",
    databaseName,
    remote ? "--remote" : "--local",
    ...(withYes ? ["--yes"] : []),
    "--json",
    "--command",
    sql,
  ];
  const stdout = runWrangler(ctx, args);
  const results = parseWranglerJson<T>(stdout);
  const first = results[0];
  if (!first || first.success === false) {
    throw new Error(`D1 查询未返回成功状态：${stdout.trim()}`);
  }
  return first;
}

function formatSummary(row: UsageSummaryRow): string {
  return `total=${row.total_rows}, done=${row.done_count}, generating=${row.generating_count}, archived=${row.archived_count}`;
}

function affectedCount(row: UsageSummaryRow, mode: ResetMode): number {
  return mode === "delete"
    ? Number(row.total_rows)
    : Number(row.done_count) + Number(row.generating_count);
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseResetQuotaArgs(argv);
  if (options.help || !options.target) {
    console.log(getUsageText());
    return;
  }

  const configPath = join(REPO_ROOT, "wrangler.jsonc");
  const resources = readWranglerResources(configPath);
  const databaseName = options.dbOverride || resources.databaseName;
  const ctx = resolveWranglerExecutionContext({
    remote: options.remote,
    useEnvToken: options.useEnvToken,
  });

  const targetLabel = options.target.all
    ? "全部用户 (--all)"
    : `@${options.target.username}`;
  const envLabel = options.remote ? "生产 (--remote)" : "本地 (--local)";
  const modeLabel =
    options.mode === "delete" ? "硬删除 (--delete)" : "安全归档 (archived)";

  console.log(
    `[portrait:reset-quota] 目标=${targetLabel} | 环境=${envLabel} | 数据库=${databaseName} | 模式=${modeLabel} | 鉴权=${ctx.authMode}`,
  );

  const beforeQuery = executeD1Json<UsageSummaryRow>(
    ctx,
    databaseName,
    options.remote,
    buildUsageSummarySql(options.target),
  );
  const beforeRow = beforeQuery.results?.[0];

  if (!beforeRow) {
    throw new Error(
      options.target.all
        ? "未查询到 ai_portraits 统计信息。"
        : `在 D1 users 表中未找到用户：${options.target.username}`,
    );
  }

  console.log(`[portrait:reset-quota] 重置前：${formatSummary(beforeRow)}`);

  const resetSql = buildResetSql(options.target, options.mode);
  const dailyCapKey = `daily_cap:portrait:${getUtcDateKey()}`;

  if (options.dryRun) {
    console.log("[portrait:reset-quota] --dry-run 模式，未执行任何修改。");
    console.log(`[portrait:reset-quota] 计划执行 SQL：${resetSql}`);
    if (options.resetDailyCap) {
      console.log(`[portrait:reset-quota] 计划删除 KV 键：${dailyCapKey}`);
    }
    return;
  }

  const toAffect = affectedCount(beforeRow, options.mode);
  if (toAffect === 0) {
    console.log("[portrait:reset-quota] 无需重置，当前已用额度为 0。");
  } else {
    const mutation = executeD1Json<Record<string, unknown>>(
      ctx,
      databaseName,
      options.remote,
      resetSql,
      true,
    );
    console.log(
      `[portrait:reset-quota] D1 更新完成：changes=${mutation.meta?.changes ?? 0}`,
    );
  }

  if (options.resetDailyCap) {
    const kvArgs = options.remote
      ? (() => {
          if (!resources.kvNamespaceId) {
            throw new Error(
              "未在 wrangler.jsonc 中找到 kv_namespaces[0].id，无法删除远端 KV 键。",
            );
          }
          return [
            "kv",
            "key",
            "delete",
            dailyCapKey,
            "--namespace-id",
            resources.kvNamespaceId,
            "--remote",
          ];
        })()
      : ["kv", "key", "delete", dailyCapKey, "--binding", resources.kvBinding, "--local"];
    runWrangler(ctx, kvArgs);
    console.log(`[portrait:reset-quota] 已删除 KV 计数键：${dailyCapKey}`);
  }

  const afterQuery = executeD1Json<UsageSummaryRow>(
    ctx,
    databaseName,
    options.remote,
    buildUsageSummarySql(options.target),
  );
  const afterRow = afterQuery.results?.[0];
  if (afterRow) {
    console.log(`[portrait:reset-quota] 重置后：${formatSummary(afterRow)}`);
  }
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return resolve(entry) === resolve(fileURLToPath(import.meta.url));
}

if (isMainModule()) {
  main().catch((error) => {
    console.error(
      `[portrait:reset-quota] 失败：${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  });
}
