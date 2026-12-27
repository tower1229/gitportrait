import type { Context } from "hono";
import { parseJsonObject, parseOptionalString, ValidationError } from "../utils/validation";
import { errorResponse, HttpStatus } from "../utils/response";

export async function parseGenerationRequest(c: Context) {
  try {
    const body = await parseJsonObject(c, { allowEmpty: true });
    // Older clients send locale. All readings use the same Chinese card.
    parseOptionalString(body, "locale", { maxLength: 16 });
    return { turnstileToken: parseOptionalString(body, "turnstileToken", { maxLength: 4096 }) };
  } catch (error) {
    const message = error instanceof ValidationError ? error.message : "请求体格式无效。";
    return errorResponse(c, HttpStatus.BAD_REQUEST, message);
  }
}
