import { AlertTriangle } from "lucide-react";
import { useSearchParams, Link } from "react-router-dom";

function getErrorMessage(errorCode: string | null) {
  switch (errorCode) {
    case "internal_server_error":
      return "服务器内部错误，请稍后重试。";
    case "unable_to_create_user":
      return "无法创建您的账户，请重试。";
    case "access_denied":
      return "访问被拒绝，请授权应用程序。";
    case "configuration_error":
      return "配置问题，请联系支持。";
    default:
      return "发生未知错误，请重试。";
  }
}

export function AuthError() {
  const [searchParams] = useSearchParams();
  const error = searchParams.get("error");

  return (
    <section className="gp-error-page" role="alert">
      <div className="gp-error-icon" aria-hidden="true">
        <AlertTriangle size={24} />
      </div>
      <h1>认证错误</h1>
      <p>{getErrorMessage(error)}</p>

      {error && (
        <div className="gp-error-code">
          错误代码： <code>{error}</code>
        </div>
      )}

      <div className="gp-error-actions">
        <Link to="/" className="gp-btn-primary">
          返回首页
        </Link>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="gp-btn-ghost"
        >
          重试
        </button>
      </div>
    </section>
  );
}
