/**
 * 安全的 JSON 解析，带类型检查
 */
export function safeJsonParse<T>(
  jsonString: string | null,
  validator: (data: any) => data is T,
  fallback: T
): T {
  if (!jsonString) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(jsonString);
    return validator(parsed) ? parsed : fallback;
  } catch (error) {
    console.warn("JSON parse error:", error);
    return fallback;
  }
}
