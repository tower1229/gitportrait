#!/usr/bin/env node
/**
 * Generic Open-Source Release Review Audit Engine (Zero-Dependency Node ESM)
 *
 * Works out-of-the-box on any Git repository and optionally loads a project
 * profile (../profile.json or --profile <path>) for repo-specific constraints.
 *
 * Usage:
 *   node .agents/skills/oss-release-review/scripts/audit.mjs [options]
 *
 * Options:
 *   --quick           Skip production build & bundle snapshot
 *   --with-custom     Run profile.customChecks (e.g., clean DB migration smoke)
 *   --base <ref>      Also audit committed diff against <ref>...HEAD (PR mode)
 *   --all-files       Run code health size/escape warnings across entire repo (default: changed files when diff exists)
 *   --verbose         Show passing checks, full command output, and artifact snapshot
 *   --profile <path>  Path to custom profile.json
 *   --json            Emit machine-readable JSON report to stdout
 *   -h, --help        Show usage
 */

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROFILE_PATH = path.resolve(SCRIPT_DIR, "..", "profile.json");

const DEFAULT_LOCAL_ONLY_FILES = [
  ".env",
  ".env.local",
  ".env.production",
  ".env.development.local",
  ".dev.vars",
];

const DEFAULT_SECRET_PATTERNS = [
  { name: "GitHub classic token", regex: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/ },
  { name: "GitHub fine-grained PAT", regex: /\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: "OpenAI project key", regex: /\bsk-proj-[A-Za-z0-9_-]{32,}\b/ },
  { name: "AWS access key ID", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Stripe live secret key", regex: /\bsk_live_[0-9a-zA-Z]{24,}\b/ },
  { name: "Slack token", regex: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/ },
  {
    name: "Private key block",
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
  },
];

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".ico",
  ".avif",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".eot",
  ".pdf",
  ".zip",
  ".gz",
  ".br",
  ".wasm",
  ".mp4",
  ".mov",
  ".mp3",
  ".sqlite",
  ".db",
]);

const SOURCE_CODE_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".swift",
]);

const STYLE_EXTENSIONS = new Set([".css", ".scss", ".less"]);

const LOCKFILES = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "Cargo.lock",
  "poetry.lock",
  "uv.lock",
  "go.sum",
]);

function parseCliArgs(argv) {
  const opts = {
    quick: false,
    withCustom: false,
    baseRef: null,
    allFiles: false,
    verbose: false,
    profilePath: null,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--quick") opts.quick = true;
    else if (arg === "--with-custom") opts.withCustom = true;
    else if (arg === "--all-files") opts.allFiles = true;
    else if (arg === "--verbose") opts.verbose = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--base") {
      opts.baseRef = argv[++i];
      if (!opts.baseRef) throw new Error("--base requires a git ref");
    } else if (arg === "--profile") {
      opts.profilePath = argv[++i];
      if (!opts.profilePath) throw new Error("--profile requires a file path");
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return opts;
}

function runGit(rootDir, args) {
  try {
    return execFileSync("git", ["-c", "core.quotepath=false", ...args], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trimEnd();
  } catch {
    return "";
  }
}

function resolveRepoRoot() {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch {
    return process.cwd();
  }
}

function loadProfile(profilePath) {
  const resolved = profilePath
    ? path.resolve(profilePath)
    : fs.existsSync(DEFAULT_PROFILE_PATH)
      ? DEFAULT_PROFILE_PATH
      : null;
  if (!resolved) return { path: null, data: {} };
  if (!fs.existsSync(resolved)) {
    throw new Error(`Profile not found: ${resolved}`);
  }
  const data = JSON.parse(fs.readFileSync(resolved, "utf8"));
  return { path: resolved, data };
}

function detectPackageManager(rootDir) {
  if (fs.existsSync(path.join(rootDir, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(rootDir, "yarn.lock"))) return "yarn";
  if (
    fs.existsSync(path.join(rootDir, "bun.lock")) ||
    fs.existsSync(path.join(rootDir, "bun.lockb"))
  ) {
    return "bun";
  }
  return "npm";
}

function detectDefaultGates(rootDir) {
  const pkgPath = path.join(rootDir, "package.json");
  if (!fs.existsSync(pkgPath)) return [];
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const scripts = pkg.scripts || {};
  const pm = detectPackageManager(rootDir);
  const runPrefix = pm === "yarn" ? "yarn" : `${pm} run`;

  const gates = [];
  if (scripts.typecheck) {
    gates.push({ name: "typecheck", command: `${runPrefix} typecheck`, phase: "fast" });
  }
  if (scripts.lint) {
    gates.push({ name: "lint", command: `${runPrefix} lint`, phase: "fast" });
  }
  if (scripts.test) {
    gates.push({
      name: "test",
      command: pm === "npm" ? "npm test" : `${runPrefix} test`,
      phase: "fast",
    });
  }
  if (scripts.build) {
    gates.push({ name: "build", command: `${runPrefix} build`, phase: "build" });
  }
  return gates;
}

function walkFiles(baseDir, targets) {
  const collected = [];
  const visit = (relPath) => {
    const absPath = path.resolve(baseDir, relPath);
    if (!fs.existsSync(absPath)) return;
    const stat = fs.statSync(absPath);
    if (stat.isFile()) {
      collected.push(relPath.replace(/\\/g, "/"));
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(absPath, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") {
          continue;
        }
        visit(path.join(relPath, entry.name));
      }
    }
  };
  for (const t of targets) visit(t);
  return collected;
}

function stripMarkdownCode(markdown) {
  // Remove fenced code blocks (``` or ~~~) and inline code spans (`...`)
  return markdown
    .replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*$/gm, "")
    .replace(/`[^`\n]+`/g, "");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function runShellCommand(command, cwd, streamOutput) {
  const startedAt = Date.now();
  const res = spawnSync(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    stdio: streamOutput ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    durationMs: Date.now() - startedAt,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }

  if (opts.help) {
    console.log(
      [
        "Usage: node .agents/skills/oss-release-review/scripts/audit.mjs [options]",
        "  --quick           Skip production build & bundle snapshot",
        "  --with-custom     Run custom checks declared in profile.json",
        "  --base <ref>      Include committed changes in <ref>...HEAD",
        "  --all-files       Run size/escape warnings across all repo files (L3)",
        "  --verbose         Print passing checks and full command output",
        "  --profile <path>  Override profile.json path",
        "  --json            Print JSON summary",
      ].join("\n")
    );
    process.exit(0);
  }

  const rootDir = resolveRepoRoot();
  let loadedProfile;
  try {
    loadedProfile = loadProfile(opts.profilePath);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(2);
  }
  const profile = loadedProfile.data;

  const checks = [];
  const bundleSnapshots = {};
  const logSection = (title) => {
    if (!opts.json && opts.verbose) console.log(`\n=== ${title} ===`);
  };
  const record = (status, name, detail, hits = []) => {
    checks.push({ status, name, detail, hits });
    if (!opts.json && (opts.verbose || status !== "pass")) {
      const tag = status === "pass" ? "[PASS]" : status === "warn" ? "[WARN]" : "[FAIL]";
      console.log(`${tag} ${name}${detail ? ` — ${detail}` : ""}`);
      if (hits.length > 0) {
        for (const h of hits.slice(0, 15)) console.log(`       ${h}`);
        if (hits.length > 15) console.log(`       ... (+${hits.length - 15} more)`);
      }
    }
  };

  // 1. Git Scope & Protected Files
  logSection("1. Git Scope & Protected Files");
  const gitStatus = runGit(rootDir, ["status", "--short"]);
  if (!opts.json && opts.verbose && gitStatus) console.log(gitStatus);

  const changedFilesSet = new Set();
  for (const line of runGit(rootDir, ["diff", "--name-only", "HEAD"]).split("\n")) {
    if (line.trim()) changedFilesSet.add(line.trim());
  }
  for (const line of runGit(rootDir, ["ls-files", "--others", "--exclude-standard"]).split("\n")) {
    if (line.trim()) changedFilesSet.add(line.trim());
  }
  if (opts.baseRef) {
    for (const line of runGit(rootDir, ["diff", "--name-only", `${opts.baseRef}...HEAD`]).split("\n")) {
      if (line.trim()) changedFilesSet.add(line.trim());
    }
  }

  const localOnlyFiles = Array.from(
    new Set([...DEFAULT_LOCAL_ONLY_FILES, ...(profile.localOnlyFiles || [])])
  );
  const trackedSecrets = runGit(rootDir, ["ls-files", "--", ...localOnlyFiles])
    .split("\n")
    .filter(Boolean);
  if (trackedSecrets.length > 0) {
    record("fail", "Local-only / secret files untracked", "Found tracked local files", trackedSecrets);
  } else {
    record("pass", "Local-only / secret files untracked", `${localOnlyFiles.length} patterns checked`);
  }

  const appendOnlyPaths = profile.appendOnlyPaths || [];
  if (appendOnlyPaths.length > 0) {
    const diffs = [];
    const worktreeDiff = runGit(rootDir, ["diff", "--name-status", "HEAD", "--", ...appendOnlyPaths]);
    if (worktreeDiff) diffs.push(...worktreeDiff.split("\n"));
    if (opts.baseRef) {
      const baseDiff = runGit(rootDir, [
        "diff",
        "--name-status",
        `${opts.baseRef}...HEAD`,
        "--",
        ...appendOnlyPaths,
      ]);
      if (baseDiff) diffs.push(...baseDiff.split("\n"));
    }
    const violations = Array.from(
      new Set(diffs.filter((line) => /^(M|D|R)/.test(line)))
    );
    if (violations.length > 0) {
      record("fail", "Append-only protected paths intact", "Modified or deleted frozen files", violations);
    } else {
      record(
        "pass",
        "Append-only protected paths intact",
        `${appendOnlyPaths.join(", ")}${opts.baseRef ? ` (vs ${opts.baseRef} + worktree)` : ""}`
      );
    }
  }

  // 2. Hardcoded Secrets Scan
  logSection("2. Generic Secret & Hygiene Scans");
  const trackedFiles = runGit(rootDir, ["ls-files"]).split("\n").filter(Boolean);
  const secretIgnore = (profile.secretScanIgnore || []).map((p) => new RegExp(p));
  const secretHits = [];
  for (const relPath of trackedFiles) {
    const baseName = path.basename(relPath);
    const ext = path.extname(relPath).toLowerCase();
    if (BINARY_EXTENSIONS.has(ext) || LOCKFILES.has(baseName)) continue;
    if (/(^|\/)(__tests__|tests?|fixtures?)\//i.test(relPath) || /\.test\.[^/]+$/i.test(baseName)) {
      continue;
    }
    if (secretIgnore.some((re) => re.test(relPath))) continue;
    const absPath = path.join(rootDir, relPath);
    if (!fs.existsSync(absPath)) continue;
    let content;
    try {
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size > 512 * 1024) continue;
      content = fs.readFileSync(absPath, "utf8");
    } catch {
      continue;
    }
    const lines = content.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      for (const rule of DEFAULT_SECRET_PATTERNS) {
        if (rule.regex.test(line)) {
          secretHits.push(`${relPath}:${idx + 1} [${rule.name}]`);
        }
      }
    }
  }
  if (secretHits.length > 0) {
    record("fail", "Hardcoded secret scan", "Potential leaked credentials detected", secretHits);
  } else {
    record("pass", "Hardcoded secret scan", `${trackedFiles.length} tracked files scanned, 0 hits`);
  }

  // 2b. Generic Code Health Signals (debugger, type escape hatches, oversized source/style files)
  const codeHealth = profile.codeHealth || {};
  const maxFileLines =
    typeof codeHealth.maxFileLines === "number" && codeHealth.maxFileLines > 0
      ? codeHealth.maxFileLines
      : 500;
  const maxStyleLines =
    typeof codeHealth.maxStyleLines === "number" && codeHealth.maxStyleLines > 0
      ? codeHealth.maxStyleLines
      : 800;
  const codeHealthIgnore = (codeHealth.ignorePaths || []).map((p) => new RegExp(p));
  const scopeToChanged = !opts.allFiles && changedFilesSet.size > 0;
  const healthTargetFiles = Array.from(new Set([...trackedFiles, ...changedFilesSet]));
  const debuggerHits = [];
  const typeEscapeHits = [];
  const oversizedFiles = [];
  let scannedSourceFiles = 0;

  for (const relPath of healthTargetFiles) {
    const baseName = path.basename(relPath);
    const ext = path.extname(relPath).toLowerCase();
    const isCode = SOURCE_CODE_EXTENSIONS.has(ext);
    const isStyle = STYLE_EXTENSIONS.has(ext);
    if (!isCode && !isStyle) continue;
    if (relPath.startsWith(".agents/")) continue;
    if (/(^|\/)(__tests__|tests?|fixtures?|mocks?)\//i.test(relPath) || /\.test\.[^/]+$/i.test(baseName)) {
      continue;
    }
    if (codeHealthIgnore.some((re) => re.test(relPath))) continue;
    const absPath = path.join(rootDir, relPath);
    if (!fs.existsSync(absPath)) continue;
    let content;
    try {
      const stat = fs.statSync(absPath);
      if (!stat.isFile()) continue;
      content = fs.readFileSync(absPath, "utf8");
    } catch {
      continue;
    }
    scannedSourceFiles++;
    const lines = content.split("\n");
    const isChanged = changedFilesSet.has(relPath);
    const lineLimit = isStyle ? maxStyleLines : maxFileLines;
    if (lines.length > lineLimit && (!scopeToChanged || isChanged)) {
      oversizedFiles.push(`${relPath} (${lines.length} lines > ${lineLimit})`);
    }
    if (isCode) {
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        if (/^\s*debugger\s*;?\s*$/.test(line)) {
          debuggerHits.push(`${relPath}:${idx + 1}`);
        }
        if ((!scopeToChanged || isChanged) && /@ts-ignore\b|@ts-nocheck\b|\bas\s+any\b/.test(line)) {
          typeEscapeHits.push(`${relPath}:${idx + 1}: ${line.trim().slice(0, 100)}`);
        }
      }
    }
  }

  if (debuggerHits.length > 0) {
    record("fail", "Zero debugger statements in source", `${debuggerHits.length} hit(s)`, debuggerHits);
  } else {
    record("pass", "Zero debugger statements in source", `${scannedSourceFiles} files scanned`);
  }

  const scopeLabel = scopeToChanged ? "changed files" : "all files";
  if (typeEscapeHits.length > 0) {
    record(
      "warn",
      `Type escape hatches (${scopeLabel})`,
      `${typeEscapeHits.length} occurrence(s) — verify necessity`,
      typeEscapeHits
    );
  } else {
    record("pass", `Type escape hatches (${scopeLabel})`, "0 hits");
  }

  if (oversizedFiles.length > 0) {
    oversizedFiles.sort((a, b) => {
      const la = Number(/\((\d+) lines/.exec(a)?.[1] || 0);
      const lb = Number(/\((\d+) lines/.exec(b)?.[1] || 0);
      return lb - la;
    });
    record(
      "warn",
      `Oversized source/style files (${scopeLabel})`,
      `${oversizedFiles.length} file(s) — review cohesion & modularity`,
      oversizedFiles
    );
  } else {
    record("pass", `Oversized source/style files (${scopeLabel})`, "0 files");
  }

  // 2c. Change Alignment: Production Code <-> Tests & Contract <-> Docs Sync
  if (changedFilesSet.size > 0) {
    const changedList = Array.from(changedFilesSet);
    const isTestFile = (relPath) =>
      /(^|\/)(__tests__|tests?|specs?)\//i.test(relPath) ||
      /\.(test|spec)\.[^/]+$/i.test(path.basename(relPath));

    const changedTests = changedList.filter(isTestFile);
    const changedProdCode = changedList.filter((relPath) => {
      if (relPath.startsWith(".agents/") || isTestFile(relPath)) return false;
      if (/\.d\.ts$/i.test(relPath)) return false;
      return SOURCE_CODE_EXTENSIONS.has(path.extname(relPath).toLowerCase());
    });

    if (changedProdCode.length > 0 && changedTests.length === 0) {
      record(
        "warn",
        "Code <-> test sync",
        `${changedProdCode.length} production source file(s) changed with 0 test file updates — verify regression coverage`,
        changedProdCode
      );
    } else {
      record(
        "pass",
        "Code <-> test sync",
        `${changedProdCode.length} prod file(s), ${changedTests.length} test file(s)`
      );
    }

    const defaultDocSyncRules = [
      {
        name: "Docs sync: runtime bindings / env contract",
        when: ["(^|/)bindings\\.ts$", "(^|/)env\\.ts$"],
        expectAny: [".env.example", "README.md"],
        hint: "Verify .env.example and deployment docs match updated environment variables",
      },
    ];
    const docSyncRules =
      Array.isArray(profile.docSyncRules) && profile.docSyncRules.length > 0
        ? profile.docSyncRules
        : defaultDocSyncRules;

    for (const rule of docSyncRules) {
      const whenRegexes = (rule.when || []).map((p) => new RegExp(p));
      const matchedSources = changedList.filter((f) => whenRegexes.some((re) => re.test(f)));
      if (matchedSources.length === 0) continue;

      const expectRegexes = (rule.expectAny || []).map((p) => {
        if (p.startsWith("^")) return new RegExp(p);
        const escaped = p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return p.endsWith("/") ? new RegExp(`^${escaped}`) : new RegExp(`^${escaped}$`);
      });
      const hasDocUpdate = changedList.some((f) => expectRegexes.some((re) => re.test(f)));
      if (!hasDocUpdate) {
        record(
          "warn",
          rule.name || "Docs sync check",
          `${rule.hint || "Verify related docs are up to date"} (expected any of: ${(rule.expectAny || []).join(", ")})`,
          matchedSources
        );
      } else {
        record("pass", rule.name || "Docs sync check", "related doc updated");
      }
    }
  }

  // Profile forbiddenPatterns
  for (const rule of profile.forbiddenPatterns || []) {
    const regex = new RegExp(rule.pattern, rule.flags || "");
    const excludeRegex = rule.exclude ? new RegExp(rule.exclude) : null;
    const files = walkFiles(rootDir, rule.paths || ["."]);
    const hits = [];
    for (const relPath of files) {
      if (excludeRegex && excludeRegex.test(relPath)) continue;
      const ext = path.extname(relPath).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;
      const absPath = path.join(rootDir, relPath);
      let content;
      try {
        content = fs.readFileSync(absPath, "utf8");
      } catch {
        continue;
      }
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (regex.test(lines[i])) {
          hits.push(`${relPath}:${i + 1}: ${lines[i].trim().slice(0, 120)}`);
        }
      }
    }
    if (hits.length > 0) {
      record(rule.severity === "warn" ? "warn" : "fail", rule.name, `${hits.length} match(es)`, hits);
    } else {
      record("pass", rule.name, "0 hits");
    }
  }

  // Warn on unwanted asset extensions in specified dirs (e.g., uncompressed .ttf)
  for (const rule of profile.warnExtensionsInDirs || []) {
    const targetDir = path.join(rootDir, rule.dir);
    const hits = [];
    if (fs.existsSync(targetDir)) {
      for (const entry of fs.readdirSync(targetDir)) {
        if (entry.toLowerCase().endsWith(rule.ext.toLowerCase())) {
          hits.push(path.join(rule.dir, entry));
        }
      }
    }
    if (hits.length > 0) {
      record("warn", rule.name || `Extension check (${rule.dir})`, rule.message || "", hits);
    } else {
      record("pass", rule.name || `Extension check (${rule.dir})`, `0 ${rule.ext} files`);
    }
  }

  // 3. Open-Source Governance & README Links
  logSection("3. Open-Source Governance & README Integrity");
  const requiredFiles = Array.from(
    new Set(["LICENSE", "README.md", ...(profile.requiredFiles || [])])
  );
  const missingFiles = requiredFiles.filter((f) => !fs.existsSync(path.join(rootDir, f)));
  if (missingFiles.length > 0) {
    record("fail", "Core open-source files", "Missing required files", missingFiles);
  } else {
    record("pass", "Core open-source files", `${requiredFiles.length}/${requiredFiles.length} present`);
  }

  const readmeFiles = (profile.readmeFiles || ["README.md", "README.en.md"]).filter((f) =>
    fs.existsSync(path.join(rootDir, f))
  );
  const brokenLinks = [];
  let checkedLinks = 0;
  for (const readme of readmeFiles) {
    const rawText = fs.readFileSync(path.join(rootDir, readme), "utf8");
    const stripped = stripMarkdownCode(rawText);
    const refs = new Set();
    for (const m of stripped.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      refs.add(m[1]);
    }
    for (const m of stripped.matchAll(/(?:src|href)=["']([^"']+)["']/gi)) {
      refs.add(m[1]);
    }
    for (const rawRef of refs) {
      if (/^(https?:|mailto:|tel:|data:|#)/i.test(rawRef)) continue;
      const clean = rawRef.split("#")[0].split("?")[0];
      if (!clean) continue;
      checkedLinks++;
      const resolved = path.resolve(rootDir, path.dirname(readme), clean);
      if (!fs.existsSync(resolved)) {
        brokenLinks.push(`${readme}: ${rawRef}`);
      }
    }
  }
  if (brokenLinks.length > 0) {
    record("fail", "README local links & assets", `${brokenLinks.length} broken`, brokenLinks);
  } else {
    record(
      "pass",
      "README local links & assets",
      `${checkedLinks} links across ${readmeFiles.join(", ")}, 0 broken`
    );
  }

  // 4. Quality Gates
  logSection("4. Quality Gates");
  const gates = profile.gates && profile.gates.length > 0 ? profile.gates : detectDefaultGates(rootDir);
  if (gates.length === 0) {
    record("warn", "Quality gates", "No standard scripts detected; configure profile.gates if needed");
  }
  let buildPassed = false;
  for (const gate of gates) {
    if (opts.quick && gate.phase === "build") {
      record("pass", `gate:${gate.name}`, "skipped (--quick)");
      continue;
    }
    const res = runShellCommand(gate.command, rootDir, !opts.json && opts.verbose);
    if (res.ok) {
      if (gate.phase === "build") buildPassed = true;
      record("pass", `gate:${gate.name}`, `${gate.command} (${res.durationMs}ms)`);
    } else {
      const tail = (res.stderr || res.stdout).trim().split("\n").slice(-15);
      record("fail", `gate:${gate.name}`, `${gate.command} exited ${res.status}`, opts.verbose ? [] : tail);
    }
  }

  // 5. Optional Custom Deep Checks
  if (opts.withCustom) {
    logSection("5. Custom Deep Checks");
    const customChecks = profile.customChecks || [];
    if (customChecks.length === 0) {
      record("warn", "Custom deep checks", "No customChecks configured in profile.json");
    }
    for (const check of customChecks) {
      const res = runShellCommand(check.command, rootDir, !opts.json && opts.verbose);
      if (res.ok) {
        record("pass", `custom:${check.name}`, `${res.durationMs}ms`);
      } else {
        const tail = (res.stderr || res.stdout).trim().split("\n").slice(-15);
        record("fail", `custom:${check.name}`, `exited ${res.status}`, opts.verbose ? [] : tail);
      }
    }
  }

  // 6. Bundle Snapshot
  if (!opts.quick && buildPassed) {
    const bundleDirs = profile.bundleDirs || (fs.existsSync(path.join(rootDir, "dist")) ? ["dist"] : []);
    if (bundleDirs.length > 0) {
      logSection("6. Build Artifact Snapshot");
      for (const dir of bundleDirs) {
        const absDir = path.join(rootDir, dir);
        if (!fs.existsSync(absDir)) continue;
        const entries = fs
          .readdirSync(absDir, { withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => {
            const size = fs.statSync(path.join(absDir, e.name)).size;
            return { file: e.name, bytes: size, human: formatBytes(size) };
          })
          .sort((a, b) => b.bytes - a.bytes);
        bundleSnapshots[dir] = entries;
        if (!opts.json && opts.verbose) {
          console.log(`--- ${dir} ---`);
          for (const item of entries) {
            console.log(`  ${item.human.padStart(9)}  ${item.file}`);
          }
        }
      }
    }
  }

  const failures = checks.filter((c) => c.status === "fail").length;
  const warnings = checks.filter((c) => c.status === "warn").length;
  const summary = {
    verdict: failures > 0 ? "BLOCKED" : warnings > 0 ? "PASS_WITH_WARNINGS" : "PASS",
    repoRoot: rootDir,
    profile: loadedProfile.path ? path.relative(rootDir, loadedProfile.path) : null,
    mode: { quick: opts.quick, withCustom: opts.withCustom, baseRef: opts.baseRef },
    counts: {
      total: checks.length,
      passed: checks.filter((c) => c.status === "pass").length,
      warnings,
      failures,
    },
    checks,
    bundleSnapshots,
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    logSection("Summary");
    console.log(
      `Verdict: ${summary.verdict} | Passed: ${summary.counts.passed} | Warnings: ${warnings} | Failures: ${failures}`
    );
  }

  process.exit(failures > 0 ? 1 : 0);
}

main();
