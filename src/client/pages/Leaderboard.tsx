import { Suspense, useState, useEffect } from "react";
import { LeaderboardSkeleton } from "../components/leaderboard/LeaderboardSkeleton";

// Leaderboard data types
interface LeaderboardEntry {
  rank: number;
  username: string;
  displayName: string | null;
  userId: string;
  avatarUrl: string;
  contributionScore: number;
  contributionGrade: string;
}

// Simple Leaderboard Item component
function LeaderboardItem({ entry }: { entry: LeaderboardEntry }) {
  return (
    <div className="flex items-center gap-4 p-4 border-b border-base-300 hover:bg-base-200/50 transition-colors">
      <div className="w-8 text-center font-bold text-primary">#{entry.rank}</div>
      <img
        src={entry.avatarUrl}
        alt={entry.username}
        className="w-10 h-10 rounded-full"
      />
      <div className="flex-1">
        <div className="font-semibold">{entry.displayName || entry.username}</div>
        <div className="text-sm text-neutral-content">@{entry.username}</div>
      </div>
      <div className="text-right">
        <div className="font-bold text-primary">{entry.contributionScore}</div>
        <div className="text-sm text-neutral-content">
          Grade: {entry.contributionGrade}
        </div>
      </div>
    </div>
  );
}

// Leaderboard List component
function LeaderboardList() {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchLeaderboard() {
      try {
        const response = await fetch("/api/leaderboard");
        const data = await response.json();

        if (data.success) {
          setLeaderboard(data.leaderboard);
        } else {
          setError(data.error || "Failed to fetch leaderboard");
        }
      } catch (err) {
        setError("Failed to connect to server");
      } finally {
        setLoading(false);
      }
    }

    fetchLeaderboard();
  }, []);

  if (loading) {
    return <LeaderboardSkeleton />;
  }

  if (error) {
    return (
      <div className="p-8 text-center text-error">
        {error}
      </div>
    );
  }

  if (leaderboard.length === 0) {
    return (
      <div className="p-8 text-center text-neutral-content">
        No leaderboard data available yet. Be the first to join!
      </div>
    );
  }

  return (
    <div>
      {leaderboard.map((entry) => (
        <LeaderboardItem key={entry.userId} entry={entry} />
      ))}
    </div>
  );
}

export default function LeaderboardPage() {
  return (
    <div className="min-h-screen bg-base-100">
      {/* Hero Section */}
      <section className="relative pt-24 pb-12 overflow-hidden">
        {/* Tech Grid Background */}
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, rgba(255, 107, 53, 0.1) 1px, transparent 0)`,
            backgroundSize: "24px 24px",
          }}
        />

        {/* Geometric Accent */}
        <div className="absolute top-32 left-1/2 transform -translate-x-1/2 w-16 h-1 bg-gradient-to-r from-primary to-accent rounded-full opacity-60" />

        <div className="container mx-auto px-6 text-center relative z-10">
          {/* Main Title */}
          <h1 className="title-hero mb-4">
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Developer
            </span>{" "}
            <span className="text-primary">Rankings</span>
          </h1>

          {/* Subtitle */}
          <p className="text-neutral-content max-w-2xl mx-auto mb-8">
            Discover top developers and see how your contributions stack up
            against the community.
          </p>

          {/* Statistics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">50K+</div>
                <div className="metric-label">Developers</div>
              </div>
            </div>
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">100K+</div>
                <div className="metric-label">Cards Generated</div>
              </div>
            </div>
            <div className="card bg-base-200/50 backdrop-blur-sm border border-base-300">
              <div className="card-body p-6 text-center">
                <div className="metric-number mb-2">4.8★</div>
                <div className="metric-label">Rating</div>
              </div>
            </div>
          </div>

          {/* Ranking description */}
          <div className="text-center mb-8">
            <p className="text-sm text-neutral-content">
              Rankings are updated daily based on GitHub activity and
              contribution patterns.
            </p>
          </div>

          {/* Stats Preview */}
          <div className="flex justify-center items-center gap-8 text-sm text-base-content/70">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span>Live Rankings</span>
            </div>
            <div className="w-px h-4 bg-base-300" />
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-blue-500 rounded-full" />
              <span>Updated Hourly</span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="container mx-auto px-6 pb-16">
        <div className="max-w-5xl mx-auto">
          {/* Leaderboard Card */}
          <div className="border border-base-300 rounded-xl shadow-2xl overflow-hidden relative">
            {/* Subtle top accent */}
            <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-primary to-transparent opacity-50" />

            <Suspense fallback={<LeaderboardSkeleton />}>
              <LeaderboardList />
            </Suspense>
          </div>

          {/* Footer Info */}
          <div className="mt-8 text-center">
            <p className="text-sm text-base-content/70">
              Rankings are calculated using our multi-dimensional scoring
              algorithm, considering contribution quality, consistency, and
              community impact.
            </p>
            <div className="mt-4 flex justify-center items-center gap-4 text-xs text-base-content/70">
              <span>🏆 Top 100 developers</span>
              <span>•</span>
              <span>📊 Real-time updates</span>
              <span>•</span>
              <span>⚡ Powered by GitPortrait AI</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
