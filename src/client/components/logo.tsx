
import React from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  href?: string;
}

export const Logo: React.FC<LogoProps> = ({ className = "", href }) => {
  // PNG Image variant - uses the logo.png asset from public folder
  const LogoImage = ({ className }: { className?: string }) => (
    <img
      src="/logo.png"
      alt="GitPortrait Logo"
      className={`w-auto ${className}`}
    />
  );

  // Logo with product name component
  const LogoWithName = ({
    href,
    className,
  }: {
    href?: string;
    className: string;
  }) =>
    href ? (
      <Link to={href} className={cn("flex items-center gap-2", className)}>
        <div className="flex-shrink-0">
          <LogoImage className="h-8 w-8" />
        </div>
        {href && (
          <span className="text-lg font-semibold tracking-wider bg-gradient-to-r from-secondary to-primary bg-clip-text text-transparent">
            GitPortrait
          </span>
        )}
      </Link>
    ) : (
      <LogoImage className={className} />
    );

  return <LogoWithName href={href} className={className} />;
};
