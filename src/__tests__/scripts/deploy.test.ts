import { describe, expect, it } from "vitest";
import { productionOrigin, workerRelease } from "../../../scripts/deploy/targets";

const project = { Name: "sample", ProjectId: "project", ZoneId: "zone" };
const origin = "https://origin.example.org";
const variables = [
  { key: "WORKER_ORIGIN", value: origin, envs: ["Production"] },
  { key: "EDGE_ORIGIN_SECRET", value: "a".repeat(64), envs: ["Production"] },
];
const worker = {
  name: "sample", vars: { APP_URL: "https://example.org" }, workers_dev: true,
  routes: [{ pattern: "origin.example.org", custom_domain: true }],
  d1_databases: [{ binding: "DB" }],
};

describe("production deployment", () => {
  it("keeps bindings and leaves the existing domain untouched", () => {
    const settings = productionOrigin(project, [project], variables);
    expect(settings).toEqual({ WORKER_ORIGIN: origin, EDGE_ORIGIN_SECRET: "a".repeat(64) });
    const config = JSON.parse(JSON.stringify(workerRelease(worker, settings.WORKER_ORIGIN)));
    expect(config.routes).toBeUndefined();
    expect(config.d1_databases).toEqual(worker.d1_databases);
    expect(config.workers_dev).toBe(true);
  });

  it.each(["Name", "ProjectId", "ZoneId"])("rejects a different Makers %s", key => {
    expect(() => productionOrigin(project, [{ ...project, [key]: "other" }], variables)).toThrow(/project/);
  });

  it("never substitutes preview keys or prints a malformed secret", () => {
    const bad = { ...variables[1], value: "private" };
    expect(() => productionOrigin(project, [project], [variables[0], bad])).toThrow(/^Invalid Makers production origin settings$/);
    expect(() => productionOrigin(project, [project], [variables[0], { ...variables[1], envs: ["Preview"] }]))
      .toThrow(/production origin/);
  });

  it("rejects origin mismatches and proxy loops before publishing", () => {
    expect(() => workerRelease(worker, "https://wrong.example.org")).toThrow(/matching/);
    expect(() => workerRelease({ ...worker, vars: { APP_URL: origin } }, origin)).toThrow(/distinct/);
    expect(() => workerRelease({ ...worker, routes: [] }, origin)).toThrow(/matching/);
  });
});
