
import { Link } from "react-router-dom";
import { useAuth } from "../../hooks/use-auth";

export function GetStartedButton() {
  const { user, isAuthenticated, isLoading, signIn } = useAuth();

  const handleGetStarted = () => {
    if (!isAuthenticated) {
      signIn();
    }
  };

  return (
    <>
      {isAuthenticated ? (
        <Link to="/git-card">
          <button className="btn btn-lg btn-primary hover:shadow-2xl shadow-primary">
            Create Your Card
          </button>
        </Link>
      ) : (
        <button
          onClick={handleGetStarted}
          disabled={isLoading}
          className="btn btn-lg w-40 py-4 btn-primary"
        >
          {isLoading ? "Loading..." : "Get Started"}
        </button>
      )}
    </>
  );
}
