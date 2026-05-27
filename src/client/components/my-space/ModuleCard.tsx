/**
 * ModuleCard Component
 *
 * PRD-07: Unified module card container with loading/empty/error states.
 * Refactored to use AdminSection for a cleaner, linear design.
 */

import { AlertCircle, RefreshCw } from "lucide-react";
import { AdminSection } from "../admin/AdminSection";

interface ModuleCardProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  headerRight?: React.ReactNode;
}

/**
 * Base module card container
 */
export function ModuleCard({
  title,
  icon,
  children,
  className = "",
  headerRight,
}: ModuleCardProps) {
  return (
    <AdminSection title={title} icon={icon} className={className} headerRight={headerRight}>
      {children}
    </AdminSection>
  );
}

interface ModuleSkeletonProps {
  title: string;
  icon?: React.ReactNode;
  lines?: number;
  className?: string;
}

/**
 * Skeleton loading state for module
 */
export function ModuleSkeleton({
  title,
  icon,
  lines = 3,
  className = "",
}: ModuleSkeletonProps) {
  return (
    <AdminSection title={title} icon={icon} className={`animate-pulse ${className}`}>
      <div className="space-y-3 mt-4">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className="h-4 bg-base-300 rounded"
            style={{ width: `${Math.random() * 40 + 60}%` }}
          />
        ))}
      </div>
    </AdminSection>
  );
}

interface ModuleErrorProps {
  title: string;
  icon?: React.ReactNode;
  message?: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Error state for module with retry button
 */
export function ModuleError({
  title,
  icon,
  message = "Failed to load",
  onRetry,
  className = "",
}: ModuleErrorProps) {
  return (
    <AdminSection title={title} icon={icon} className={className}>
      <div className="flex items-center gap-3 text-error mt-4 p-4 bg-error/5 rounded-xl border border-error/10">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <span className="text-sm">{message}</span>
        {onRetry && (
          <button
            onClick={onRetry}
            className="btn btn-ghost btn-sm ml-auto text-error hover:bg-error/10"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        )}
      </div>
    </AdminSection>
  );
}

interface ModuleEmptyProps {
  title: string;
  icon?: React.ReactNode;
  message: string;
  action?: {
    label: string;
    href?: string;
    onClick?: () => void;
  };
  className?: string;
}

/**
 * Empty state for module with optional action
 */
export function ModuleEmpty({
  title,
  icon,
  message,
  action,
  className = "",
}: ModuleEmptyProps) {
  return (
    <AdminSection title={title} icon={icon} className={className}>
      <div className="text-center py-8 bg-base-200/30 rounded-xl mt-4 border border-dashed border-base-content/10">
        <p className="text-base-content/60 text-sm">{message}</p>
        {action && (
          action.href ? (
            <a href={action.href} className="btn btn-primary btn-sm mt-3">
              {action.label}
            </a>
          ) : (
            <button
              onClick={action.onClick}
              className="btn btn-primary btn-sm mt-3"
            >
              {action.label}
            </button>
          )
        )}
      </div>
    </AdminSection>
  );
}
