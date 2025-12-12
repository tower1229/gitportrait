import { cn } from "@/lib/utils";
import { ReactNode } from "react";

interface BadgeProps {
  children: ReactNode;
  variant?:
    | "default"
    | "secondary"
    | "outline"
    | "destructive"
    | "success"
    | "warning"
    | "info";
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Badge({
  children,
  variant = "default",
  size = "md",
  className,
}: BadgeProps) {
  const baseClasses =
    "inline-flex items-center font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2";

  const variantClasses = {
    default: "bg-primary text-primary-content hover:bg-primary/80",
    secondary: "bg-secondary text-primary-content hover:bg-secondary/80",
    outline:
      "border border-input bg-background hover:bg-accent hover:text-accent-content",
    destructive:
      "bg-destructive text-destructive-content hover:bg-destructive/80",
    success: "bg-success text-success-content hover:bg-success/80",
    warning: "bg-warning text-warning-content hover:bg-warning/80",
    info: "bg-info text-info-content hover:bg-info/80",
  };

  const sizeClasses = {
    sm: "rounded-md px-2 py-0.5 text-xs",
    md: "rounded-lg px-2.5 py-0.5 text-sm",
    lg: "rounded-xl px-3 py-1 text-base",
  };

  return (
    <span
      className={cn(
        baseClasses,
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
    >
      {children}
    </span>
  );
}
