import { useSearchParams, Link } from "react-router-dom";

export function AuthError() {
  const [searchParams] = useSearchParams();
  const error = searchParams.get("error");

  const getErrorMessage = (error: string | null) => {
    switch (error) {
      case "internal_server_error":
        return "An internal server error occurred. Please try again later.";
      case "unable_to_create_user":
        return "We couldn't create your account. Please try again.";
      case "access_denied":
        return "Access was denied. Please authorize the application.";
      case "configuration_error":
        return "There's a configuration issue. Please contact support.";
      default:
        return "An unknown error occurred. Please try again.";
    }
  };

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-md mx-auto text-center">
        <div className="text-error text-6xl mb-6">⚠️</div>
        <h1 className="text-3xl font-bold mb-4">Authentication Error</h1>
        <p className="text-base-content/70 mb-8">
          {getErrorMessage(error)}
        </p>

        {error && (
          <div className="bg-error/10 border border-error/30 rounded-lg p-4 mb-8">
            <p className="text-sm text-error">
              Error code: <code>{error}</code>
            </p>
          </div>
        )}

        <div className="flex flex-col gap-4">
          <Link to="/" className="btn btn-primary">
            Return Home
          </Link>
          <button
            onClick={() => window.location.reload()}
            className="btn btn-outline"
          >
            Try Again
          </button>
        </div>
      </div>
    </div>
  );
}
