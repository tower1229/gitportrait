import { House, RotateCw } from "lucide-react";
import { Link } from "react-router-dom";
import { BrandMark } from "./brand-mark";

interface Props {
  heading: string;
  compact?: boolean;
  message?: string;
  code?: string | null;
  home?: boolean;
  onRetry?: () => void;
  retryLabel?: string;
}

export function Recovery({
  heading,
  compact = false,
  message,
  code,
  home = false,
  onRetry,
  retryLabel = "重试",
}: Props) {
  const loading = !onRetry;
  return (
    <section
      className="gp-recovery"
      data-compact={compact}
      role={loading ? "status" : "alert"}
      aria-busy={loading}
    >
      <div className="gp-rx-inner">
        <div className="gp-rx-beacon" data-active={loading}>
          <BrandMark size={39} />
        </div>
        <h1>{heading}</h1>
        {message && <p>{message}</p>}
        {code && (
          <div className="gp-rx-code">
            错误代码 <code>{code}</code>
          </div>
        )}
        {onRetry && (
          <div className="gp-rx-actions">
            {home && (
              <Link to="/">
                <House size={16} aria-hidden />
                返回首页
              </Link>
            )}
            <button onClick={onRetry}>
              <RotateCw size={16} aria-hidden />
              {retryLabel}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
