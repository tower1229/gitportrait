interface Project {
  Name: string;
  ProjectId: string;
  ZoneId: string;
}

interface Variable {
  key: string;
  envs: string[];
  value: string;
}

export function productionOrigin(project: Project, projects: Project[], variables: Variable[]) {
  // A token chooses its own workspace. Deploying by name alone can create a new project.
  if (!project.ProjectId || !project.ZoneId || !/^[a-z0-9-]+$/.test(project.Name) ||
      !projects.some(p => p.Name === project.Name && p.ProjectId === project.ProjectId && p.ZoneId === project.ZoneId)) {
    throw new Error("Makers token does not match the linked project");
  }
  const value = (key: string) => variables.find(v => v.key === key && v.envs.includes("Production"))?.value;
  const WORKER_ORIGIN = value("WORKER_ORIGIN");
  const EDGE_ORIGIN_SECRET = value("EDGE_ORIGIN_SECRET");
  if (!WORKER_ORIGIN || !URL.canParse(WORKER_ORIGIN) || !WORKER_ORIGIN.startsWith("https://") ||
      new URL(WORKER_ORIGIN).origin !== WORKER_ORIGIN ||
      !EDGE_ORIGIN_SECRET || !/^[a-f0-9]{64}$/.test(EDGE_ORIGIN_SECRET)) {
    throw new Error("Invalid Makers production origin settings");
  }
  return { WORKER_ORIGIN, EDGE_ORIGIN_SECRET };
}

interface WorkerConfig {
  name: string;
  vars: { APP_URL: string };
  routes?: { pattern: string; custom_domain: boolean }[];
  route?: string;
  workers_dev: boolean;
}

export function workerRelease(config: WorkerConfig, origin: string) {
  const app = config.vars.APP_URL;
  const routes = config.routes;
  if (!config.name || !URL.canParse(app) || !app.startsWith("https://") || new URL(app).origin !== app ||
      app === origin || config.route || routes?.length !== 1 || !routes[0].custom_domain ||
      "https://" + routes[0].pattern !== origin || typeof config.workers_dev !== "boolean") {
    throw new Error("Expected distinct public and Worker origins and one matching custom domain");
  }
  // The existing domain is managed separately. Do not request zone write access in CI.
  return { ...config, routes: undefined };
}
