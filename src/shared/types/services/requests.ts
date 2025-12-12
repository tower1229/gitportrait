/**
 * 请求相关类型定义
 * 迁移自: types/extended-request.ts 和 lib/types/extended-request.ts
 */

/**
 * 扩展的 RequestInit 接口，支持 Next.js 的 next 属性
 * 支持 Next.js 特有的缓存和重新验证功能
 */
export interface ExtendedRequestInit extends RequestInit {
  next?: {
    /** 缓存重新验证时间（秒） */
    revalidate?: number;
    /** 缓存标签 */
    tags?: string[];
  };
}

/**
 * 类型守卫：检查是否为有效的 ExtendedRequestInit
 */
export function isExtendedRequestInit(
  options: any
): options is ExtendedRequestInit {
  return (
    typeof options === "object" &&
    options !== null &&
    (options.next === undefined ||
      (typeof options.next === "object" &&
        options.next !== null &&
        (options.next.revalidate === undefined ||
          typeof options.next.revalidate === "number") &&
        (options.next.tags === undefined || Array.isArray(options.next.tags))))
  );
}

/**
 * 创建安全的 ExtendedRequestInit 对象
 */
export function createExtendedRequestInit(
  options: Partial<ExtendedRequestInit> = {}
): ExtendedRequestInit {
  const safeOptions: ExtendedRequestInit = {
    ...options,
  };

  if (options.next) {
    safeOptions.next = {
      ...(typeof options.next.revalidate === "number" && {
        revalidate: options.next.revalidate,
      }),
      ...(Array.isArray(options.next.tags) && { tags: options.next.tags }),
    };
  }

  return safeOptions;
}
