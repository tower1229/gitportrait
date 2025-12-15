import { useState } from "react";

interface OptimizedImageProps {
  src: string;
  alt: string;
  className?: string;
  width?: number;
  height?: number;
  priority?: boolean;
  fallback?: string;
  fill?: boolean;
  sizes?: string;
  quality?: number;
  placeholder?: "blur" | "empty";
  blurDataURL?: string;
  style?: React.CSSProperties;
  draggable?: boolean;
}

export function OptimizedImage({
  src,
  alt,
  className = "",
  width,
  height,
  priority = false,
  fallback = "/images/placeholder-avatar.png",
  fill = false,
  sizes = "100vw",
  quality = 75,
  placeholder = "empty",
  blurDataURL,
  style,
  draggable,
}: OptimizedImageProps) {
  const [error, setError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // 处理加载错误
  const handleError = () => {
    setError(true);
  };

  // 处理加载完成
  const handleLoad = () => {
    setIsLoading(false);
  };

  // 如果加载失败，显示 fallback
  if (error) {
    return (
      <img
        src={fallback}
        alt={alt}
        className={className}
        width={width}
        height={height}
        style={style}
        draggable={draggable}
      />
    );
  }

  // 使用标准 img 标签
  const imgStyle: React.CSSProperties = {
    ...style,
    ...(fill ? { position: "absolute" as const, inset: 0, width: "100%", height: "100%", objectFit: "cover" as const } : {}),
  };

  return (
    <div
      className={`${fill ? "relative h-full w-full" : ""} ${isLoading ? "animate-pulse bg-gray-200" : ""}`}
      style={fill ? { position: "relative" } : undefined}
    >
      <img
        src={src}
        alt={alt}
        className={className}
        width={fill ? undefined : width}
        height={fill ? undefined : height}
        style={imgStyle}
        draggable={draggable}
        onError={handleError}
        onLoad={handleLoad}
        loading={priority ? "eager" : "lazy"}
      />
    </div>
  );
}
