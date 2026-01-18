/**
 * ModuleCard Component
 *
 * PRD-07: Unified module card container with loading/empty/error states.
 * Used for all sections in My Space page.
 */

import { AlertCircle, RefreshCw } from "lucide-react";

interface ModuleCardProps {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Base module card container
 */
export function ModuleCard({
  title,
  icon,
  children,
  className = "",
}: ModuleCardProps) {
  return (
    <div
      className={`card bg-base-200 border-dashed-neutral ${className}`}
    >
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          {icon}
          {title}
        </h2>
        {children}
      </div>
    </div>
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
    <div
      className={`card bg-base-200 border-dashed-neutral animate-pulse ${className}`}
    >
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          {icon}
          {title}
        </h2>
        <div className="space-y-3 mt-2">
          {Array.from({ length: lines }).map((_, i) => (
            <div
              key={i}
              className="h-4 bg-base-300 rounded"
              style={{ width: `${Math.random() * 40 + 60}%` }}
            />
          ))}
        </div>
      </div>
    </div>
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
    <div
      className={`card bg-base-200 border border-dashed border-error/30 ${className}`}
    >
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          {icon}
          {title}
        </h2>
        <div className="flex items-center gap-3 text-error mt-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span className="text-sm">{message}</span>
          {onRetry && (
            <button
              onClick={onRetry}
              className="btn btn-ghost btn-sm ml-auto"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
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
    <div
      className={`card bg-base-200 border-dashed-neutral ${className}`}
    >
      <div className="card-body">
        <h2 className="card-title text-lg gap-2">
          {icon}
          {title}
        </h2>
        <div className="text-center py-4">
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
      </div>
    </div>
  );
}

