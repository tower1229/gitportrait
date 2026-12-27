import { Recovery } from "@/components/ui/Recovery";
import { useSearchParams } from "react-router-dom";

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
    <Recovery
      heading="认证错误"
      message={getErrorMessage(error)}
      code={error}
      home
      onRetry={() => window.location.reload()}
    />
  );
}
