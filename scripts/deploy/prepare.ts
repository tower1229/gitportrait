import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { productionOrigin, workerRelease } from "./targets";

const { MAKERS_CLI, MAKERS_API_TOKEN, MAKERS_PROJECT, WORKER_CONFIG, GITHUB_ENV } = process.env;
if (!MAKERS_CLI || !MAKERS_API_TOKEN || !MAKERS_PROJECT || !WORKER_CONFIG || !GITHUB_ENV) {
  throw new Error("Missing deployment settings in production");
}

// The CLI prints unmasked environment values. Keep stdout, stderr and parse errors out of logs.
function run(args: string[], env: NodeJS.ProcessEnv, label: string) {
  const result = spawnSync(process.execPath, args, { env, encoding: "utf8", timeout: 120_000 });
  if (result.status !== 0) throw new Error(label + " failed");
  return result.stdout.trim();
}

function parse(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Expected JSON deployment settings or CLI output");
  }
}

const project = parse(MAKERS_PROJECT);
mkdirSync(".edgeone");
writeFileSync(".edgeone/project.json", MAKERS_PROJECT, { mode: 0o600, flag: "wx" });
const { PATH, HOME } = process.env;
const auth = { PATH, HOME, MAKERS_API_TOKEN };
const projects = run([MAKERS_CLI, "project", "list", "--name", project.Name, "--json"], auth, "Project lookup");
const variables = run([MAKERS_CLI, "env", "list", "--json"], auth, "Environment lookup");
const origin = productionOrigin(project, parse(projects).items, parse(variables).items);
const worker = workerRelease(parse(WORKER_CONFIG), origin.WORKER_ORIGIN);
writeFileSync("wrangler.jsonc", JSON.stringify(worker), { mode: 0o600, flag: "wx" });
const output = run(["--import", "tsx", "scripts/makers/prepare.ts", MAKERS_CLI],
  { PATH, HOME, ...origin }, "Makers packaging");
const bundle = output.split("\n").at(-1);
if (!bundle || !/^dist\/makers-[\w-]+\/\.edgeone$/.test(bundle)) throw new Error("Invalid bundle path");
appendFileSync(GITHUB_ENV, `MAKERS_BUNDLE=${bundle}\n`);
