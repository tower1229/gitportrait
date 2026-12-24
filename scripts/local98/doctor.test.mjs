import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectLocal98 } from "./doctor.mjs";

const installed = {
  node: "22.12.0", env: {},
  has: file => file.startsWith("node_modules/"),
  verify: assert.fail,
};

test("missing tools or an unsupported Node version block the source checks", async () => {
  for (const node of ["20.19.0", "22.11.0"]) {
    const result = await inspectLocal98({ ...installed, node });
    assert.equal(result.exitCode, 1);
    assert.match(result.report, /Node >=22.12/);
  }
  const result = await inspectLocal98({ ...installed, has: () => false });
  assert.equal(result.exitCode, 1);
  assert.match(result.report, /miniflare.*npm ci/);
  assert.doesNotMatch(result.report, /工具已安装/);
});

test("a clone with dependencies needs neither credentials nor photos for source tests", async () => {
  const { report, exitCode } = await inspectLocal98(installed);
  assert.equal(exitCode, 0);
  assert.match(report, /npm run test:98/);
  assert.match(report, /npm run dev:client/);
  assert.match(report, /npm run dev:public/);
  assert.match(report, /缺少 .dev.vars/);
  assert.match(report, /未找到 .*evidence.sha256/);
  assert.doesNotMatch(report, /npm run dev:98:full/);
});

test("a damaged pool does not block source tests or disclose raw errors or environment", async () => {
  const { exitCode, report } = await inspectLocal98({
    ...installed, has: () => true,
    env: { LOCAL98_SOUL_MODE: "private-value", get AI_GATEWAY_API_KEY() { return assert.fail(); } },
    verify: () => { throw new Error("private-file-name"); },
  });
  assert.equal(exitCode, 0);
  assert.match(report, /校验失败/);
  assert.match(report, /LOCAL98_SOUL_MODE 无效/);
  assert.doesNotMatch(report, /private-|npm run dev:98:full/);
});

test("a verified pool still requires credentials and explicit permission for paid inference", async () => {
  const { report } = await inspectLocal98({
    ...installed, node: "24.0.0", has: () => true,
    env: { LOCAL98_SOUL_MODE: "flash", GITHUB_TOKENS: "private-token" }, verify: async () => {},
  });
  assert.match(report, /98 张原图和构图校验通过/);
  assert.match(report, /未核实配置/);
  assert.match(report, /未经授权/);
  assert.match(report, /LOCAL98_SOUL_MODE=free npm run dev:98:full/);
  assert.doesNotMatch(report, /private-token/);
});
