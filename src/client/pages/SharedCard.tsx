import { useParams } from "react-router-dom";
import { Link } from "react-router-dom";

export function SharedCard() {
  const { token } = useParams<{ token: string }>();

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="max-w-2xl mx-auto text-center">
        <h1 className="text-3xl font-bold mb-6">Shared Card</h1>
        <p className="text-base-content/70 mb-8">
          Token: {token}
        </p>

        {/* TODO: Implement shared card display */}
        <div className="card bg-base-200 border border-base-300 mb-8">
          <div className="card-body">
            <div className="skeleton h-80 w-full"></div>
            <p className="text-base-content/70 mt-4">Loading shared card...</p>
          </div>
        </div>

        <div className="flex justify-center gap-4">
          <Link to="/" className="btn btn-primary">
            Create Your Own
          </Link>
          <Link to="/leaderboard" className="btn btn-outline">
            View Leaderboard
          </Link>
        </div>
      </div>
    </div>
  );
}
