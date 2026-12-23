import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test, { type TestContext } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { batchId, save } from "./store";
import type { Photo } from "./types";

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));
const tsx = import.meta.resolve("tsx");
const offline = "data:text/javascript," + encodeURIComponent(`
  globalThis.fetch = async () => {
    process.stderr.write("Unexpected fetch in offline CLI test\\n");
    throw new Error("Network disabled in CLI test");
  };
`);

function fixture(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "wallpaper-refill-cli-"));
  t.after(() => rmSync(cwd, { recursive: true }));
  return { cwd, root: join(cwd, ".wallpaper-refill") };
}

function seedBacklog(root: string) {
  return [0, 32].map((offset) => {
    const photos = Array.from({ length: 32 }, (_, index): Photo => {
      const id = String(offset + index);
      const sha256 = id.padStart(64, "0");
      return {
        id, sha256, provider: "bing", query: "random", topic: "unknown",
        page: "https://example.test/" + id, file: `raw/${sha256}.jpg`,
        width: 960, height: 640, visual: id.padStart(16, "0"),
      };
    });
    const id = batchId(photos);
    save(join(root, "batches", id + ".json"), { id, photos });
    return id;
  }).sort();
}

function launch(cwd: string, ...args: string[]) {
  const child = spawn(process.execPath, ["--import", tsx, "--import", offline, cli, ...args], {
    cwd, env: {}, stdio: ["ignore", "pipe", "pipe"], timeout: 10_000, killSignal: "SIGKILL",
  });
  let stdout = "", stderr = "";
  child.stdout.setEncoding("utf8").on("data", (text: string) => { stdout += text; });
  child.stderr.setEncoding("utf8").on("data", (text: string) => { stderr += text; });
  const closed = new Promise<{
    code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string;
  }>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
  return { child, closed };
}

test("watch checks immediately, waits at a two-batch backlog, and stops on Ctrl-C", async (t) => {
  const { cwd, root } = fixture(t);
  const pending = seedBacklog(root);
  const { child, closed } = launch(cwd, "watch");
  const lines = createInterface({ input: child.stdout });
  try {
    const line = await Promise.race([
      once(lines, "line").then(([line]) => String(line)),
      closed.then(({ code, signal, stderr }) => assert.fail(`watch exited before its first check (${code ?? signal}): ${stderr}`)),
    ]);
    const check = JSON.parse(line);
    assert.deepEqual(check.pending, pending);
    assert.equal(check.requests, 0);
    assert.match(check.reason, /先复核/);
    assert.deepEqual(readdirSync(join(root, "runs")), []);
    assert.ok(!existsSync(join(root, "state.json")));

    await sleep(100);
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    assert.ok(child.kill("SIGINT"));
    const result = await closed;
    assert.deepEqual(result, { code: null, signal: "SIGINT", stdout: line + "\n", stderr: "" });
  } finally {
    lines.close();
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await closed;
  }
});

test("watch rejects sample sources and manual request limits", async (t) => {
  const { cwd, root } = fixture(t);
  for (const args of [["--samples"], ["--limit", "1"]]) {
    const result = await launch(cwd, "watch", ...args).closed;
    assert.equal(result.code, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /--samples 仅供手动/);
    assert.doesNotMatch(result.stderr, /Unexpected fetch/);
  }
  assert.ok(!existsSync(root));
});

test("manual request limits reject out-of-range and noninteger values before checking inventory", async (t) => {
  const { cwd, root } = fixture(t);
  seedBacklog(root);
  for (const limit of ["0", "97", "1.5", "abc"]) {
    const result = await launch(cwd, "cycle", "--limit", limit).closed;
    assert.deepEqual(result, { code: 1, signal: null, stdout: "", stderr: "limit 必须为 1 到 96\n" });
  }
  for (const limit of ["1", "96"]) {
    const result = await launch(cwd, "fill", "--limit", limit).closed;
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.equal(JSON.parse(result.stdout).requests, 0);
  }
});
