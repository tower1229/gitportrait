import { useAuth } from "../hooks/use-auth";
import { Link } from "react-router-dom";

export function Dashboard() {
  const { user } = useAuth();

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Dashboard</h1>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Total Cards</div>
          <div className="stat-value text-primary">0</div>
          <div className="stat-desc">Create your first card</div>
        </div>

        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Shared Links</div>
          <div className="stat-value text-secondary">0</div>
          <div className="stat-desc">Active share links</div>
        </div>

        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Views</div>
          <div className="stat-value text-accent">0</div>
          <div className="stat-desc">Total card views</div>
        </div>

        <div className="stat bg-base-200 rounded-box">
          <div className="stat-title">Plan</div>
          <div className="stat-value text-info">Free</div>
          <div className="stat-desc">
            <Link to="/subscription" className="link link-hover">Upgrade</Link>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title">My Cards</h2>
            <p className="text-base-content/70">Manage your created cards</p>
            {/* TODO: Implement cards list */}
            <div className="card-actions justify-end mt-4">
              <Link to="/git-card" className="btn btn-primary">Create New</Link>
            </div>
          </div>
        </div>

        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title">Share Center</h2>
            <p className="text-base-content/70">Manage your shared links</p>
            {/* TODO: Implement share links list */}
            <div className="card-actions justify-end mt-4">
              <button className="btn btn-outline">View All</button>
            </div>
          </div>
        </div>
      </div>

      {/* User Info */}
      <div className="card bg-base-200 border border-base-300 mt-6">
        <div className="card-body">
          <h2 className="card-title">Account Info</h2>
          <div className="flex items-center gap-4 mt-4">
            {user?.image && (
              <img
                src={user.image}
                alt={user.name || "User"}
                className="w-12 h-12 rounded-full"
              />
            )}
            <div>
              <p className="font-medium">{user?.name}</p>
              <p className="text-base-content/70 text-sm">{user?.email}</p>
            </div>
          </div>
          <div className="card-actions justify-end mt-4">
            <Link to="/dashboard/settings" className="btn btn-outline btn-sm">Settings</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
