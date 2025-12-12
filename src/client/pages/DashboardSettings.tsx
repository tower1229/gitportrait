import { useAuth } from "../hooks/use-auth";

export function DashboardSettings() {
  const { user, signOut } = useAuth();

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-6">Settings</h1>

      {/* Profile Settings */}
      <div className="card bg-base-200 border border-base-300 mb-6">
        <div className="card-body">
          <h2 className="card-title">Profile</h2>

          <div className="flex items-center gap-4 mt-4">
            {user?.image && (
              <img
                src={user.image}
                alt={user.name || "User"}
                className="w-16 h-16 rounded-full"
              />
            )}
            <div>
              <p className="font-medium">{user?.name}</p>
              <p className="text-base-content/70 text-sm">{user?.email}</p>
            </div>
          </div>

          <p className="text-base-content/70 mt-4 text-sm">
            Profile information is synced from your GitHub account.
          </p>
        </div>
      </div>

      {/* Subscription Settings */}
      <div className="card bg-base-200 border border-base-300 mb-6">
        <div className="card-body">
          <h2 className="card-title">Subscription</h2>
          <p className="text-base-content/70">Current plan: Free</p>

          <div className="card-actions justify-end mt-4">
            <button className="btn btn-primary">Upgrade to Pro</button>
          </div>
        </div>
      </div>

      {/* Data Management */}
      <div className="card bg-base-200 border border-base-300 mb-6">
        <div className="card-body">
          <h2 className="card-title">Data Management</h2>

          <div className="flex flex-col gap-4 mt-4">
            <div className="flex justify-between items-center">
              <div>
                <p className="font-medium">Refresh GitHub Data</p>
                <p className="text-base-content/70 text-sm">
                  Sync your latest GitHub activity
                </p>
              </div>
              <button className="btn btn-outline btn-sm">Refresh</button>
            </div>

            <div className="flex justify-between items-center">
              <div>
                <p className="font-medium">Export Data</p>
                <p className="text-base-content/70 text-sm">
                  Download your card data
                </p>
              </div>
              <button className="btn btn-outline btn-sm">Export</button>
            </div>
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      <div className="card bg-error/10 border border-error/30">
        <div className="card-body">
          <h2 className="card-title text-error">Danger Zone</h2>

          <div className="flex justify-between items-center mt-4">
            <div>
              <p className="font-medium">Sign Out</p>
              <p className="text-base-content/70 text-sm">
                Sign out of your account
              </p>
            </div>
            <button
              onClick={() => signOut()}
              className="btn btn-error btn-sm"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
