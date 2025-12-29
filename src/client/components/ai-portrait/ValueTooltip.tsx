/**
 * ValueTooltip Component
 *
 * Displays raw field value in a tooltip, supporting both hover (desktop) and click (mobile).
 */

import { useState, useEffect, useRef } from "react";

interface ValueTooltipProps {
  children: React.ReactNode;
  rawValue: string;
  fieldName: string;
  className?: string;
}

export function ValueTooltip({
  children,
  rawValue,
  fieldName,
  className = "",
}: ValueTooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);

  // Click outside to close (mobile)
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <div
        ref={buttonRef}
        className="cursor-pointer"
        onClick={() => setIsOpen(!isOpen)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => {
          // Delay close to avoid flickering
          setTimeout(() => setIsOpen(false), 100);
        }}
      >
        {children}
      </div>
      {isOpen && (
        <div
          ref={tooltipRef}
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 w-max max-w-xs"
          onMouseEnter={() => setIsOpen(true)}
          onMouseLeave={() => setIsOpen(false)}
        >
          <div className="bg-base-100 border border-base-300 rounded-lg shadow-lg p-2 text-xs">
            <div className="font-medium mb-1">{fieldName}</div>
            <div className="text-base-content/70 font-mono break-all">
              {rawValue}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

