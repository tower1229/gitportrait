import { useAuth } from "../hooks/use-auth";
import { Link } from "react-router-dom";

export function MySpace() {
  const { user } = useAuth();

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">My Space</h1>

      {/* User Profile Section */}
      <div className="card bg-base-200 border border-base-300 mb-8">
        <div className="card-body">
          <div className="flex items-center gap-4">
            {user?.image && (
              <img
                src={user.image}
                alt={user.name || "User"}
                className="w-16 h-16 rounded-full"
              />
            )}
            <div>
              <h2 className="card-title">{user?.name || "Developer"}</h2>
              <p className="text-base-content/70">{user?.email}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Link to="/git-card" className="card bg-base-200 border border-base-300 hover:border-primary transition-colors">
          <div className="card-body">
            <h2 className="card-title">Create Card</h2>
            <p>Generate a new GitHub profile card</p>
          </div>
        </Link>

        <Link to="/git-insights" className="card bg-base-200 border border-base-300 hover:border-primary transition-colors">
          <div className="card-body">
            <h2 className="card-title">View Insights</h2>
            <p>Explore your GitHub analytics</p>
          </div>
        </Link>

        <Link to="/dashboard" className="card bg-base-200 border border-base-300 hover:border-primary transition-colors">
          <div className="card-body">
            <h2 className="card-title">Dashboard</h2>
            <p>Manage your settings and cards</p>
          </div>
        </Link>
      </div>

      {/* Recent Cards */}
      <div className="card bg-base-200 border border-base-300">
        <div className="card-body">
          <h2 className="card-title mb-4">Recent Cards</h2>
          <p className="text-base-content/70">No cards created yet. Start by creating your first card!</p>
          {/* TODO: Implement recent cards list */}
        </div>
      </div>
    </div>
  );
}
