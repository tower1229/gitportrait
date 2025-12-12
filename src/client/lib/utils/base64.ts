/**
 * Base64 解码工具函数
 * 专门处理 GitHub API 返回的 Base64 格式
 */

/**
 * 解码 GitHub API 返回的 Base64 内容
 * GitHub API 返回的 Base64 每60个字符一行，需要清理换行符
 *
 * @param content - Base64 编码的内容
 * @returns 解码后的字符串内容
 */
export function decodeGitHubBase64Content(content: string): string {
  try {
    if (!content) return "";

    // 清理 GitHub API 返回的换行符格式
    const cleanedContent = content.replace(/\s/g, "");
    if (!cleanedContent) return "";

    return atob(cleanedContent);
  } catch (error) {
    console.error("Failed to decode GitHub base64 content:", error);
    return "";
  }
}

/**
 * 验证内容是否为有效的 Base64 格式
 *
 * @param content - 待验证的内容
 * @returns 是否为有效的 Base64 格式
 */
export function isValidBase64Content(content: string): boolean {
  try {
    if (!content || content.trim() === "") return false;

    // 清理 GitHub API 的换行符格式
    const cleanedContent = content.replace(/\s/g, "");
    if (!cleanedContent) return false;

    // 基本的 Base64 格式检查：只包含 Base64 字符
    const base64Regex = /^[A-Za-z0-9+/]*={0,2}$/;
    if (!base64Regex.test(cleanedContent)) return false;

    // 直接尝试解码，这是最可靠的验证方法
    const decoded = atob(cleanedContent);
    return decoded.length > 0;
  } catch (error) {
    return false;
  }
}
