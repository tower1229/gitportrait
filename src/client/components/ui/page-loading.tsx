
import Loading from "@/components/loading";
import { cn } from "@/lib/utils";

interface PageLoadingProps {
  className?: string;
  style?: React.CSSProperties;
  variant?: "default" | "minimal" | "overlay";
  size?: "sm" | "md" | "lg";
}

export function PageLoading({
  className = "",
  style,
  variant = "default",
  size = "md",
}: PageLoadingProps) {
  const baseClasses = "flex items-center justify-center";

  const variantClasses = {
    default: "w-full h-screen bg-base-100",
    minimal: "w-full h-32 bg-transparent",
    overlay: "fixed inset-0 z-50 bg-black/80 backdrop-blur-sm",
  };

  const sizeClasses = {
    sm: "scale-75",
    md: "scale-100",
    lg: "scale-125",
  };

  return (
    <div
      className={cn(
        baseClasses,
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      style={{
        position: variant === "overlay" ? "fixed" : "relative",
        ...style,
      }}
    >
      <Loading />
    </div>
  );
}

// 默认导出，保持向后兼容
export default PageLoading;
