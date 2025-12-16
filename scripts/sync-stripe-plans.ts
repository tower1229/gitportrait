#!/usr/bin/env node
/**
 * Sync Stripe recurring prices into local/remote D1 subscription_plans.
 *
 * Why:
 * - Keep Stripe Price IDs out of the client
 * - Use `GET /api/subscription/plans` + `POST /api/subscription/checkout` (planId-based)
 *
 * Requirements:
 * - STRIPE_SECRET_KEY in `.dev.vars` or environment
 *
 * Usage:
 *   yarn stripe:sync-plans --plan pro --interval month
 *   yarn stripe:sync-plans --plan pro --interval month --lookup-key gitportrait_pro_monthly
 *   yarn stripe:sync-plans --plan pro --interval month --price-id price_123
 *   yarn stripe:sync-plans --plan pro --interval month --remote
 */

import Stripe from "stripe";
import { execSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

type PlanId = "pro" | "premium";
type Interval = "month" | "year";

const FALLBACK_DB_NAME = "github-card-db";

function log(message: string, type: "info" | "success" | "warn" | "error" = "info") {
  const icons = { info: "ℹ️", success: "✅", warn: "⚠️", error: "❌" };
  // eslint-disable-next-line no-console
  console.log(`${icons[type]} ${message}`);
}

function parseArgs(argv: string[]) {
  const args = new Map<string, string>();
  const flags = new Set<string>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;

    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      flags.add(key);
    } else {
      args.set(key, next);
      i++;
    }
  }

  const plan = (args.get("plan") || "pro").toLowerCase() as PlanId;
  const interval = (args.get("interval") || "month").toLowerCase() as Interval;
  const lookupKey = args.get("lookup-key") || "";
  const priceIdOverride = args.get("price-id") || "";
  const dbName = args.get("db") || "";
  const isRemote = flags.has("remote");

  return { plan, interval, lookupKey, priceIdOverride, dbName, isRemote };
}

function readDevVars(): Record<string, string> {
  const env: Record<string, string> = {};
  const devVarsPath = resolve(process.cwd(), ".dev.vars");

  if (!existsSync(devVarsPath)) return env;

  const content = readFileSync(devVarsPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key) env[key] = value;
  }
  return env;
}

function stripJsonc(input: string): string {
  // Remove /* */ comments
  let out = input.replace(/\/\*[\s\S]*?\*\//g, "");
  // Remove // comments
  out = out.replace(/^\s*\/\/.*$/gm, "");
  return out;
}

function getDefaultDbNameFromWranglerJsonc(): string {
  try {
    const configPath = resolve(process.cwd(), "wrangler.jsonc");
    if (!existsSync(configPath)) return FALLBACK_DB_NAME;

    const raw = readFileSync(configPath, "utf-8");
    const json = JSON.parse(stripJsonc(raw)) as {
      d1_databases?: Array<{ database_name?: string }>;
    };
    const dbName = json?.d1_databases?.[0]?.database_name;
    return dbName ? String(dbName) : FALLBACK_DB_NAME;
  } catch {
    return FALLBACK_DB_NAME;
  }
}

function execD1(
  dbName: string,
  command: string,
  isRemote: boolean,
  extraEnv?: Record<string, string>
): string {
  try {
    const remoteFlag = isRemote ? " --remote" : " --local";
    return execSync(
      `npx wrangler d1 execute ${dbName}${remoteFlag} --command "${command}"`,
      {
        encoding: "utf-8",
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, ...(extraEnv || {}) },
      }
    );
  } catch (error: unknown) {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    if (err.stderr) {
      // eslint-disable-next-line no-console
      console.error("D1 Error:", err.stderr);
    }
    throw new Error(
      (err.stderr || err.stdout || err.message || "D1 execute failed").trim()
    );
  }
}

function choosePrice(
  prices: Stripe.Price[],
  plan: PlanId,
  interval: Interval
): Stripe.Price | null {
  // Filter by interval first
  const intervalMatches = prices.filter((p) => {
    if (!p.active) return false;
    if (!p.recurring || p.type !== "recurring") return false;
    if (p.recurring.interval !== interval) return false;
    return true;
  });

  if (!intervalMatches.length) return null;

  // Try matching by metadata first (highest priority)
  for (const p of intervalMatches) {
    const metaPlan =
      (p.metadata?.planId ||
        p.metadata?.plan_id ||
        p.metadata?.plan ||
        "")?.toLowerCase() || "";
    if (metaPlan && metaPlan === plan) return p;
  }

  // Try matching by lookup_key
  for (const p of intervalMatches) {
    const lk = (p.lookup_key || "").toLowerCase();
    if (lk && lk.includes(plan) && lk.includes(interval)) return p;
  }

  // Try matching by product name (e.g., "Github Card Pro" contains "pro")
  for (const p of intervalMatches) {
    const product = p.product;
    if (typeof product === "object" && product !== null) {
      const productName = ((product as Stripe.Product).name || "").toLowerCase();
      if (productName.includes(plan)) return p;
    }
  }

  // Fallback: if only one price matches the interval, use it
  if (intervalMatches.length === 1) {
    log(`Auto-selecting the only ${interval}ly price available`, "info");
    return intervalMatches[0];
  }

  return null;
}

async function main(): Promise<void> {
  const devVars = readDevVars();
  const { plan, interval, lookupKey, priceIdOverride, isRemote } = parseArgs(
    process.argv.slice(2)
  );
  const dbName =
    parseArgs(process.argv.slice(2)).dbName || getDefaultDbNameFromWranglerJsonc();

  if (plan !== "pro" && plan !== "premium") {
    log(`Invalid --plan: ${plan}. Use pro|premium`, "error");
    process.exit(1);
  }
  if (interval !== "month" && interval !== "year") {
    log(`Invalid --interval: ${interval}. Use month|year`, "error");
    process.exit(1);
  }

  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || devVars.STRIPE_SECRET_KEY || "";

  if (!stripeSecretKey) {
    log("Missing STRIPE_SECRET_KEY. Add it to `.dev.vars` or environment.", "error");
    process.exit(1);
  }

  const cfApiToken =
    process.env.CLOUDFLARE_API_TOKEN || devVars.CLOUDFLARE_API_TOKEN || "";
  if (isRemote && !cfApiToken) {
    log(
      "Missing CLOUDFLARE_API_TOKEN for --remote. Add it to `.dev.vars` or environment.",
      "error"
    );
    process.exit(1);
  }

  const stripe = new Stripe(stripeSecretKey, {
    apiVersion: "2025-11-17.clover",
    typescript: true,
  });

  let chosenPriceId = priceIdOverride.trim();
  let productId = "";
  let currency = "usd";
  let unitAmount = 0;

  if (!chosenPriceId) {
    log("Fetching prices from Stripe…", "info");
    let price: Stripe.Price | null = null;

    if (lookupKey) {
      const list = await stripe.prices.list({
        active: true,
        lookup_keys: [lookupKey],
        limit: 10,
        expand: ["data.product"],
      });
      price = choosePrice(list.data, plan, interval) || list.data[0] || null;
    } else {
      // Scan active recurring prices and pick by metadata / lookup_key heuristics.
      const list = await stripe.prices.list({
        active: true,
        limit: 100,
        expand: ["data.product"],
      });
      price = choosePrice(list.data, plan, interval);
    }

    if (!price) {
      log(
        `No matching Stripe price found (plan=${plan}, interval=${interval}). ` +
          `Tip: set metadata.planId=${plan} on the price, or pass --lookup-key / --price-id.`,
        "error"
      );
      process.exit(1);
    }

    chosenPriceId = price.id;
    productId = typeof price.product === "string" ? price.product : price.product?.id || "";
    currency = (price.currency || "usd").toLowerCase();
    unitAmount = price.unit_amount ?? 0;
  } else {
    log("Using --price-id override (skipping Stripe lookup).", "info");
    const price = await stripe.prices.retrieve(chosenPriceId);
    productId = typeof price.product === "string" ? price.product : price.product?.id || "";
    currency = (price.currency || "usd").toLowerCase();
    unitAmount = price.unit_amount ?? 0;
  }

  log(
    `Selected price: ${chosenPriceId} (amount=${unitAmount} ${currency}, interval=${interval})`,
    "success"
  );

  const planKey = `${plan}_${interval}`;
  const now = Date.now();
  const safeName = plan === "pro" ? "Pro" : "Premium";
  const description =
    plan === "pro"
      ? "Enhanced features for developers"
      : "Everything for power users";

  // Keep features as empty array by default; you can manage it elsewhere.
  const upsertSql =
    `INSERT INTO subscription_plans ` +
    `(id, name, description, price, currency, interval, features, is_active, stripe_price_id, stripe_product_id, created_at, updated_at) VALUES (` +
    `'${planKey}', '${safeName}', '${description}', ${unitAmount}, '${currency.toUpperCase()}', '${interval}', '[]', 1, '${chosenPriceId}', '${productId}', ${now}, ${now}` +
    `) ON CONFLICT(id) DO UPDATE SET ` +
    `price=excluded.price, currency=excluded.currency, interval=excluded.interval, ` +
    `stripe_price_id=excluded.stripe_price_id, stripe_product_id=excluded.stripe_product_id, ` +
    `updated_at=excluded.updated_at;`;

  log(
    `Upserting subscription_plans.${planKey} into D1 (${isRemote ? "remote" : "local"}: ${dbName})…`,
    "info"
  );
  execD1(dbName, upsertSql, isRemote, cfApiToken ? { CLOUDFLARE_API_TOKEN: cfApiToken } : undefined);

  const verify = execD1(
    dbName,
    `SELECT id, interval, price, currency, stripe_price_id, stripe_product_id FROM subscription_plans WHERE id='${planKey}';`,
    isRemote,
    cfApiToken ? { CLOUDFLARE_API_TOKEN: cfApiToken } : undefined
  );
  // eslint-disable-next-line no-console
  console.log(verify);

  log("Done. You can now call /api/subscription/plans and /api/subscription/checkout.", "success");
}

main().catch((e) => {
  log(e instanceof Error ? e.message : "Unknown error", "error");
  process.exit(1);
});


