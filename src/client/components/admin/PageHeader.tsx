import React from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  avatar?: string;
  align?: "left" | "center";
}

export function PageHeader({ title, subtitle, icon, avatar, align = "center" }: PageHeaderProps) {
  return (
    <div className={`mb-12 font-serif ${align === "center" ? "text-center" : "text-left flex flex-col md:flex-row md:items-center gap-4"}`}>
      {align === "left" && (avatar || icon) && (
        <div className="flex-shrink-0">
          {avatar ? (
            <img src={avatar} alt="Avatar" className="w-14 h-14 rounded-full shadow-sm" />
          ) : (
            <div className="w-14 h-14 bg-base-200 flex items-center justify-center rounded-full text-primary">
              {icon}
            </div>
          )}
        </div>
      )}
      <div>
        <h1 
          className="text-4xl md:text-5xl font-bold tracking-tight mb-4 text-base-content" 
          style={{ fontFamily: "var(--font-display)" }}
        >
          {title}
        </h1>
        {subtitle && (
          <p className={`text-base-content/60 text-lg font-sans ${align === "center" ? "max-w-xl mx-auto" : ""}`}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
