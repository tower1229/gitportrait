// VoidZero Dashboard Layout - Modern Dashboard Components
// Created: 2025-01-30
// Purpose: VoidZero美学的现代化仪表板布局系统


import React from "react";
import { Link } from "react-router-dom";
// Button component replaced with DaisyUI btn class // Button component replaced with DaisyUI btn class;
import { GithubButton } from "@/components/auth/github-button";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/logo";

interface VoidZeroDashboardLayoutProps {
  children: React.ReactNode;
  className?: string;
}

interface VoidZeroGridProps {
  children: React.ReactNode;
  className?: string;
  columns?: 1 | 2 | 3 | 4;
}

interface VoidZeroCardProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  loading?: boolean;
  error?: string;
  actions?: React.ReactNode;
  variant?: "default" | "data" | "chart" | "feature";
}

// VoidZero Dashboard Navbar
function VoidZeroDashboardNavbar() {
  return (
    <nav className="sticky top-0 w-full bg-base-100/95 backdrop-blur-sm z-50 border-b border-base-300">
      <div className="container mx-auto px-6 py-4 flex items-center justify-between">
        {/* Left: Logo */}
        <Logo href="/" className="h-12" />

        {/* Right: User component */}
        <GithubButton />
      </div>
    </nav>
  );
}

// Main layout container - VoidZero Style
export function VoidZeroDashboardLayout({
  children,
  className,
}: VoidZeroDashboardLayoutProps) {
  return (
    <div className="min-h-screen bg-base-100">
      {/* Dashboard navbar */}
      <VoidZeroDashboardNavbar />

      {/* Main content area */}
      <div className={cn("px-6 py-8 md:px-8 lg:px-12", className)}>
        <div className="mx-auto max-w-7xl">{children}</div>
      </div>
    </div>
  );
}

// Responsive grid container - VoidZero Style
export function VoidZeroGrid({
  children,
  className,
  columns = 3,
}: VoidZeroGridProps) {
  const gridCols = {
    1: "grid-cols-1",
    2: "grid-cols-1 lg:grid-cols-2",
    3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
    4: "grid-cols-1 md:grid-cols-2 lg:grid-cols-4",
  };

  return (
    <div className={cn("grid gap-6 md:gap-8", gridCols[columns], className)}>
      {children}
    </div>
  );
}

// VoidZero Dashboard card component
export function VoidZeroCard({
  children,
  className,
  title,
  description,
  icon,
  loading = false,
  error,
  actions,
  variant = "default",
}: VoidZeroCardProps) {
  const variants = {
    default: "/50 border-base-300",
    data: "bg-gradient-to-br from-bg-secondary/50 to-bg-primary/30 border-base-300 hover:border-gray-600",
    chart: "/30 border-base-300",
    feature:
      "bg-gradient-to-br from-primary/5 to-secondary/5 border-primary/20",
  };

  return (
    <div
      className={cn(
        // Base styles
        "relative overflow-hidden rounded-lg border backdrop-blur-sm",
        "transition-all duration-300 hover:shadow-lg hover:shadow-primary/5",
        // Variant styles
        variants[variant],
        // Responsive padding
        "p-6 md:p-8",
        className
      )}
    >
      {/* Geometric accent line for feature variant */}
      {variant === "feature" && (
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-primary to-secondary opacity-60" />
      )}

      {/* Card header */}
      {(title || icon || actions) && (
        <div className="mb-6 flex items-start justify-between">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-primary/20 to-secondary/10 border border-base-300">
                <div className="text-primary">{icon}</div>
              </div>
            )}
            <div>
              {title && <h3 className="title-card text-primary">{title}</h3>}
              {description && (
                <p className="text-sm text-neutral-content mt-1">
                  {description}
                </p>
              )}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="rounded-lg border border-error/20 bg-destructive/5 p-4">
          <div className="flex items-center gap-2 text-sm text-destructive">
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            {error}
          </div>
        </div>
      )}

      {/* Loading state */}
      {loading && !error && (
        <div className="space-y-4">
          <div className="animate-pulse">
            <div className="h-4 bg-base-100 rounded w-3/4 mb-3"></div>
            <div className="h-4 bg-base-100 rounded w-1/2 mb-3"></div>
            <div className="h-4 bg-base-100 rounded w-2/3"></div>
          </div>
        </div>
      )}

      {/* Card content */}
      {!loading && !error && children}

      {/* Hover glow effect for data variant */}
      {variant === "data" && (
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-secondary/5 opacity-0 hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
      )}
    </div>
  );
}

// Special layout components

// Full-width card (spans all columns)
export function VoidZeroFullWidthCard({
  children,
  className,
  ...props
}: VoidZeroCardProps) {
  return (
    <div className="md:col-span-2 lg:col-span-3">
      <VoidZeroCard className={className} {...props}>
        {children}
      </VoidZeroCard>
    </div>
  );
}

// Half-width card (spans 2 columns on desktop)
export function VoidZeroHalfWidthCard({
  children,
  className,
  ...props
}: VoidZeroCardProps) {
  return (
    <div className="lg:col-span-2">
      <VoidZeroCard className={className} {...props}>
        {children}
      </VoidZeroCard>
    </div>
  );
}

// Statistics card with enhanced styling
interface VoidZeroStatsCardProps {
  title: string;
  value: string | number;
  change?: {
    value: number;
    trend: "up" | "down" | "neutral";
  };
  icon?: React.ReactNode;
  description?: string;
  loading?: boolean;
  gradient?: string;
}

export function VoidZeroStatsCard({
  title,
  value,
  change,
  icon,
  description,
  loading = false,
  gradient = "from-primary/20 to-secondary/10",
}: VoidZeroStatsCardProps) {
  if (loading) {
    return (
      <VoidZeroCard loading={true} variant="data">
        <div></div>
      </VoidZeroCard>
    );
  }

  return (
    <VoidZeroCard variant="data" className="group">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <p className="metric-label text-base-content/70">{title}</p>
          <p className="metric-number-small text-primary">
            {typeof value === "number" ? value.toLocaleString() : value}
          </p>
          {description && (
            <p className="text-xs text-base-content/70">{description}</p>
          )}
        </div>
        {icon && (
          <div
            className={cn(
              "flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br border border-base-300",
              gradient,
              "group-hover:scale-105 transition-transform duration-200"
            )}
          >
            <div className="text-primary">{icon}</div>
          </div>
        )}
      </div>

      {change && (
        <div className="mt-4 flex items-center gap-2">
          <div
            className={cn(
              "flex items-center gap-1 text-xs font-medium font-mono",
              change.trend === "up" && "text-success",
              change.trend === "down" && "text-destructive",
              change.trend === "neutral" && "text-base-content/70"
            )}
          >
            {change.trend === "up" && (
              <svg
                className="h-3 w-3"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M7 17l10-10M17 7l-10 10"
                />
              </svg>
            )}
            {change.trend === "down" && (
              <svg
                className="h-3 w-3"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 17l-10-10M7 7l10 10"
                />
              </svg>
            )}
            {Math.abs(change.value)}%
          </div>
          <span className="text-xs text-base-content/70">vs last period</span>
        </div>
      )}
    </VoidZeroCard>
  );
}

// Dashboard header with VoidZero styling
interface VoidZeroDashboardHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export function VoidZeroDashboardHeader({
  title,
  description,
  actions,
}: VoidZeroDashboardHeaderProps) {
  return (
    <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="title-hero text-primary">{title}</h1>
        {description && (
          <p className="text-sm text-neutral-content mt-1">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  );
}

// Mobile navigation for VoidZero dashboard (optional)
interface VoidZeroMobileNavProps {
  items: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    active?: boolean;
    onClick?: () => void;
  }>;
}

export function VoidZeroMobileNav({ items }: VoidZeroMobileNavProps) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-base-100/95 backdrop-blur-sm border-t border-base-300 md:hidden">
      <div className="flex items-center justify-around py-3">
        {items.map((item) => (
          <button
            key={item.id}
            onClick={item.onClick}
            className={cn(
              "flex flex-col items-center gap-1 px-3 py-2 text-xs",
              "transition-colors duration-200 rounded-lg",
              item.active
                ? "text-primary bg-primary/10"
                : "text-base-content/70 hover:text-primary hover:"
            )}
          >
            <div className="h-5 w-5">{item.icon}</div>
            <span className="font-medium">{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
