export interface BrandMarkProps {
  size?: number;
  variant?: "color" | "monochrome";
  optical?: "default" | "small";
  animated?: boolean;
  className?: string;
}

const OUTER_ANGLES = [0, 90, 180, 270] as const;

/**
 * GitPortrait 原生品牌标志：菲涅尔聚光灯头（Projector Lamp）
 * 四瓣机械灯筒遮光卡口 + 同心菲涅尔聚光环 + 穿透式宽银幕十字星芒
 */
export function BrandMark({
  size = 30,
  variant = "color",
  optical = "default",
  animated = false,
  className,
}: BrandMarkProps) {
  const isSmall = optical === "small" || size <= 18;
  const isMono = variant === "monochrome";
  const ink = isMono ? "currentColor" : "var(--gp-ink, #fcf8ef)";
  const accent = isMono ? "currentColor" : "var(--gp-gold, #ffac68)";

  const outerStroke = isSmall ? 5.2 : 4.2;
  const rootClass = ["gp-mark", animated ? "gp-mark-animated" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={rootClass}
    >
      {/* 外层四瓣放映机灯筒卡口 */}
      <g className="gp-lamp-bezel">
        {OUTER_ANGLES.map((deg) => (
          <path
            key={deg}
            d="M 38.0 8.8 A 24 24 0 0 1 55.2 26.0"
            stroke={ink}
            strokeWidth={outerStroke}
            strokeLinecap="butt"
            transform={deg ? `rotate(${deg} 32 32)` : undefined}
          />
        ))}
        {!isSmall && (
          <g stroke={ink} strokeWidth="1.2" opacity="0.38">
            <line x1="15.2" y1="15.2" x2="12.2" y2="12.2" />
            <line x1="48.8" y1="15.2" x2="51.8" y2="12.2" />
            <line x1="15.2" y1="48.8" x2="12.2" y2="51.8" />
            <line x1="48.8" y1="48.8" x2="51.8" y2="51.8" />
          </g>
        )}
      </g>

      {/* 内层菲涅尔聚光环（极小尺寸自动隐去以保锐度） */}
      {!isSmall && (
        <g className="gp-lamp-fresnel">
          {OUTER_ANGLES.map((deg) => (
            <path
              key={deg}
              d="M 36.8 17.6 A 15.2 15.2 0 0 1 46.4 27.2"
              stroke={ink}
              strokeWidth="1.9"
              opacity="0.76"
              strokeLinecap="butt"
              transform={deg ? `rotate(${deg} 32 32)` : undefined}
            />
          ))}
        </g>
      )}

      {/* 穿透灯筒的暖琥珀宽银幕十字星芒与炽白灯芯 */}
      <g className="gp-lamp-flare">
        <path
          d="M 32 9.5 Q 32 32 58.5 32 Q 32 32 32 54.5 Q 32 32 5.5 32 Q 32 32 32 9.5 Z"
          fill={accent}
        />
        <circle cx="32" cy="32" r={isSmall ? 5.6 : 4.8} fill={accent} />
        {!isMono && (
          <circle cx="32" cy="32" r={isSmall ? 2.3 : 2.1} fill={ink} />
        )}
      </g>
    </svg>
  );
}
