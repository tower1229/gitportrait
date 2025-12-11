import useSWR from "swr";
import { Link } from "react-router-dom";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export default function Leaderboard() {
  const { data, isLoading } = useSWR("/api/leaderboard", fetcher);

  return (
    <div className="min-h-screen bg-base-100">
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">Leaderboard</h1>
          <Link to="/" className="btn btn-ghost">
            ← Back to Home
          </Link>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <span className="loading loading-spinner loading-lg"></span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-zebra">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>User</th>
                  <th>Score</th>
                  <th>Stars</th>
                  <th>Commits</th>
                </tr>
              </thead>
              <tbody>
                {data?.users?.length > 0 ? (
                  data.users.map((user: any, index: number) => (
                    <tr key={user.id}>
                      <td>{index + 1}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <img
                            src={user.avatarUrl}
                            alt={user.name}
                            className="w-8 h-8 rounded-full"
                          />
                          {user.name}
                        </div>
                      </td>
                      <td>{user.contributionScore}</td>
                      <td>{user.totalStars}</td>
                      <td>{user.commits}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-base-content/50">
                      No data available yet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
