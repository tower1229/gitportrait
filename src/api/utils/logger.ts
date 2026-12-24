export type LogLevel = "info" | "warn" | "error";

export interface LogFields {
  [key: string]: unknown;
}

declare module "hono" {
  interface ContextVariableMap {
    requestId?: string;
  }
}

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

export function resolveRequestId(incoming?: string | null): string {
  const trimmed = incoming?.trim();
  if (trimmed && REQUEST_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }
  return crypto.randomUUID();
}

function serializeError(error: unknown): Record<string, unknown> | string {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
    };
  }
  return String(error);
}

export function logStructured(
  level: LogLevel,
  event: string,
  fields: LogFields = {}
): void {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  };
  if ("error" in fields && fields.error !== undefined) {
    payload.error = serializeError(fields.error);
  }

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, fields?: LogFields): void {
  logStructured("info", event, fields);
}

export function logWarn(event: string, fields?: LogFields): void {
  logStructured("warn", event, fields);
}

export function logError(event: string, fields?: LogFields): void {
  logStructured("error", event, fields);
}
