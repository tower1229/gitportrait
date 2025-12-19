import { useState, useEffect } from "react";

/**
 * 响应式断点配置
 */
export const BREAKPOINTS = {
  sm: 640, // 小屏幕（手机横屏）
  md: 768, // 中等屏幕（平板）
  lg: 1024, // 大屏幕（桌面）
  xl: 1280, // 超大屏幕
} as const;

/**
 * 响应式尺寸信息
 */
export interface ResponsiveInfo {
  /** 窗口宽度 */
  width: number;
  /** 窗口高度 */
  height: number;
  /** 是否为移动端（宽度 < 768px） */
  isMobile: boolean;
  /** 是否为平板（宽度 >= 768px 且 < 1024px） */
  isTablet: boolean;
  /** 是否为桌面端（宽度 >= 1024px） */
  isDesktop: boolean;
  /** 是否为小屏幕（宽度 < 640px） */
  isSmall: boolean;
}

/**
 * 响应式 Hook
 * 监听窗口尺寸变化，返回当前响应式信息
 */
export function useResponsive(): ResponsiveInfo {
  const [size, setSize] = useState<ResponsiveInfo>(() => {
    // 服务端渲染时使用默认值
    if (typeof window === "undefined") {
      return {
        width: 1920,
        height: 1080,
        isMobile: false,
        isTablet: false,
        isDesktop: true,
        isSmall: false,
      };
    }

    const width = window.innerWidth;
    const height = window.innerHeight;

    return {
      width,
      height,
      isMobile: width < BREAKPOINTS.md,
      isTablet: width >= BREAKPOINTS.md && width < BREAKPOINTS.lg,
      isDesktop: width >= BREAKPOINTS.lg,
      isSmall: width < BREAKPOINTS.sm,
    };
  });

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;

      setSize({
        width,
        height,
        isMobile: width < BREAKPOINTS.md,
        isTablet: width >= BREAKPOINTS.md && width < BREAKPOINTS.lg,
        isDesktop: width >= BREAKPOINTS.lg,
        isSmall: width < BREAKPOINTS.sm,
      });
    };

    // 初始设置
    handleResize();

    // 监听窗口尺寸变化
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  return size;
}

