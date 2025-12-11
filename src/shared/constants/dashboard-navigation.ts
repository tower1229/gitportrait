// V5.1 Dashboard Feature - Centralized Navigation Configuration
// Created: 2025-06-22
// Purpose: 统一的Dashboard导航配置，避免重复定义

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
  description: string;
  badge?: string;
}

export const DASHBOARD_NAV_ITEMS: NavItem[] = [
  {
    id: "analytics",
    label: "Analytics",
    href: "/dashboard",
    description: "Advanced GitHub data analysis and insights",
  },
  {
    id: "ai",
    label: "AI Profile",
    href: "/dashboard/ai",
    description: "AI description generation and customization",
  },
  {
    id: "share",
    label: "Share Center",
    href: "/dashboard/share",
    description: "Manage sharing links and templates",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/dashboard/settings",
    description: "Account and app settings",
  },
];

/**
 * 根据路径获取当前导航项
 */
export function getCurrentNavItem(pathname: string): NavItem | undefined {
  return DASHBOARD_NAV_ITEMS.find((item) => item.href === pathname);
}

/**
 * 检查路径是否匹配导航项
 */
export function isNavItemActive(item: NavItem, pathname: string): boolean {
  return item.href === pathname;
}
