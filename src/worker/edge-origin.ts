import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { Bindings } from "@/shared/types/bindings";

/** Direct Worker deployments continue to use Cloudflare's own client address. */
export function restoreEdgeRequest(request: Request, env: Bindings): Request | null {
  const key = request.headers.get("x-gp-edge-key");
  if (key === null) return request;

  const secret = env.EDGE_ORIGIN_SECRET;
  const ip = request.headers.get("x-gp-edge-ip");
  if (!secret || secret.length < 32 || !ip || !isIP(ip)) return null;
  const encoder = new TextEncoder();
  const actual = encoder.encode(key);
  const expected = encoder.encode(secret);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const url = new URL(request.url);
  const publicUrl = new URL(env.APP_URL);
  url.protocol = publicUrl.protocol;
  url.host = publicUrl.host;
  const restored = new Request(url, request);
  restored.headers.delete("x-gp-edge-key");
  restored.headers.delete("x-gp-edge-ip");
  restored.headers.set("host", publicUrl.host);
  restored.headers.set("cf-connecting-ip", ip);
  restored.headers.set("x-forwarded-for", ip);
  return restored;
}
