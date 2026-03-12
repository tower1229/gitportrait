import React from "react";

interface AdminSectionProps {
  title?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  headerRight?: React.ReactNode;
  noBorder?: boolean;
}

export function AdminSection({ 
  title, 
  icon, 
  children, 
  className = "", 
  headerRight,
  noBorder = false
}: AdminSectionProps) {
  const hasHeader = title || icon || headerRight;

  return (
    <div className={`space-y-6 pt-4 ${!noBorder ? "border-t border-base-content/10" : ""} ${className}`}>
      {hasHeader && (
        <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
          <div className="flex items-center gap-3">
            {icon && (
              <div className="bg-primary/10 p-2 rounded-full text-primary shrink-0">
                {icon}
              </div>
            )}
            {title && (
              <h2 className="text-xl font-semibold tracking-tight">
                {title}
              </h2>
            )}
          </div>
          {headerRight && (
            <div>{headerRight}</div>
          )}
        </div>
      )}
      <div className="px-1 md:px-2">
        {children}
      </div>
    </div>
  );
}
