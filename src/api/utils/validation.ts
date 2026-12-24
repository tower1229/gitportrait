import type { Context } from "hono";

export class ValidationError extends Error {
  readonly status = 400 as const;

  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function parseJsonObject(
  c: Context,
  options: { allowEmpty?: boolean } = {}
): Promise<Record<string, unknown>> {
  const raw = await c.req.text();
  if (!raw.trim()) {
    if (options.allowEmpty) {
      return {};
    }
    throw new ValidationError("请求体不能为空。");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ValidationError("请求体不是有效 JSON。");
  }

  if (!isPlainObject(parsed)) {
    throw new ValidationError("请求体必须是 JSON 对象。");
  }

  return parsed;
}

export function parseOptionalString(
  obj: Record<string, unknown>,
  key: string,
  options: { maxLength?: number } = {}
): string | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ValidationError(`字段 ${key} 必须是字符串。`);
  }
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    throw new ValidationError(`字段 ${key} 长度超出限制。`);
  }
  return value;
}

export function parseOptionalBoolean(
  obj: Record<string, unknown>,
  key: string
): boolean | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    throw new ValidationError(`字段 ${key} 必须是布尔值。`);
  }
  return value;
}

export function parseOptionalPositiveInt(
  obj: Record<string, unknown>,
  key: string
): number | undefined {
  const value = obj[key];
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value <= 0
  ) {
    throw new ValidationError(`字段 ${key} 必须是正整数。`);
  }
  return value;
}
