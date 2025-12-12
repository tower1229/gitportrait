import { Link } from "react-router-dom";

// Level System Visualization
const LevelSystemChart = () => {
  const levels = [
    {
      level: "S",
      title: "Elite Contributor",
      subtitle: "Elite Contributor",
      criteria: "3-4 dimensions outstanding (≥80 points)",
      description:
        "Outstanding performance across multiple dimensions, well-rounded development",
      color: "from-yellow-400 to-yellow-600",
      count: "5%",
    },
    {
      level: "A",
      title: "Dual-Domain Expert",
      subtitle: "Dual-Domain Expert",
      criteria: "2 dimensions outstanding (≥80 points)",
      description: "Professional level achieved in two core dimensions",
      color: "from-gray-300 to-gray-500",
      count: "15%",
    },
    {
      level: "B",
      title: "Specialized Contributor",
      subtitle: "Specialized Contributor",
      criteria: "1 dimension outstanding (≥80 points)",
      description: "Professional strength demonstrated in specific dimensions",
      color: "from-orange-400 to-orange-600",
      count: "25%",
    },
    {
      level: "B",
      title: "Potential Contributor",
      subtitle: "Potential Contributor",
      criteria: "Highest score <80 but ≥60 points",
      description:
        "Balanced development across dimensions with growth potential",
      color: "from-blue-400 to-blue-600",
      count: "35%",
    },
    {
      level: "C",
      title: "Growing Contributor",
      subtitle: "Growing Contributor",
      criteria: "Highest score <60 points",
      description: "Building your contribution trajectory",
      color: "from-gray-500 to-gray-700",
      count: "20%",
    },
  ];

  return (
    <div className="grid gap-4 grid-cols-1 md:grid-cols-5">
      {levels.map((item, index) => (
        <div
          key={index}
          className="text-center transition-transform duration-300 group hover:scale-105"
        >
          <div
            className={`w-20 h-20 rounded-full bg-gradient-to-br ${item.color} flex items-center justify-center text-3xl font-bold text-primary-content mx-auto mb-3 shadow-lg`}
          >
            {item.level}
          </div>
          <h3 className="font-semibold text-lg text-primary-content mb-1">
            {item.title}
          </h3>
          <p className="text-xs mb-1 text-orange-400">{item.subtitle}</p>
          <p className="text-sm mb-2 text-gray-300">{item.criteria}</p>
          <p className="text-xs mb-1 text-gray-500">{item.description}</p>
          <p className="text-xs text-gray-400">{item.count} of users</p>
        </div>
      ))}
    </div>
  );
};

export default function AboutPage() {
  return (
    <div className="bg-gradient-to-b to-base-300 min-h-screen from-base-200 via-base-200 text-base-content">
      <main className="relative overflow-hidden">
        {/* Background Image */}
        <div className="inset-0 z-0 fixed">
          <div
            className="bg-cover bg-center bg-no-repeat opacity-50 inset-0 absolute"
            style={{
              backgroundImage: "url(/images/about_bg.png)",
            }}
          ></div>
        </div>

        {/* Hero Section */}
        <section className="px-4 pt-32 pb-20 z-10 relative sm:px-6 lg:px-8">
          <div className="mx-auto text-center max-w-7xl">
            <span className="badge badge-outline font-medium bg-orange-500/20 border-orange-500/50 text-sm mb-6 text-orange-300">
              V4.2 Multi-Dimensional Assessment
            </span>
            <h1 className="bg-clip-text bg-gradient-to-r font-bold from-orange-400 via-orange-500 to-orange-600 text-transparent mb-6 text-4xl md:text-6xl">
              GitHub Developer Assessment
            </h1>
            <p className="mx-auto text-xl mb-12 max-w-3xl text-gray-300">
              V4.2 Intelligent Scoring Algorithm: Scientific multi-dimensional analysis and domain excellence evaluation
            </p>
          </div>
        </section>

        {/* Four Dimensions Section */}
        <section className="py-20 px-4 z-10 relative sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <h2 className="font-bold text-center mb-6 text-3xl">
              <span className="bg-clip-text bg-gradient-to-r from-blue-400 to-purple-600 text-transparent">
                Four-Dimensional Framework
              </span>
            </h2>
            <p className="mx-auto mb-16 max-w-3xl text-gray-400 text-center">
              Based on V4.2 intelligent scoring algorithm, using scientific multi-dimensional analysis. Each dimension has an equal weight of 25%, using non-linear growth models and intelligent tiered scoring.
            </p>

            {/* Four Dimensions Cards */}
            <div className="grid gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  title: "Code Architect",
                  icon: "💻",
                  description: "Code creation and architecture capabilities",
                  color: "from-blue-500 to-blue-600",
                },
                {
                  title: "Community Builder",
                  icon: "🤝",
                  description: "Collaboration and community building",
                  color: "from-green-500 to-green-600",
                },
                {
                  title: "Open Source Pioneer",
                  icon: "🌟",
                  description: "Open source influence and leadership",
                  color: "from-yellow-500 to-yellow-600",
                },
                {
                  title: "Innovation Explorer",
                  icon: "🚀",
                  description: "Technical exploration and learning",
                  color: "from-purple-500 to-purple-600",
                },
              ].map((dim, index) => (
                <div
                  key={index}
                  className="bg-gradient-to-br border rounded-xl from-gray-800/50 to-gray-700/30 border-gray-600/50 p-6 transition-transform hover:scale-105"
                >
                  <div
                    className={`w-14 h-14 rounded-full bg-gradient-to-br ${dim.color} flex items-center justify-center text-2xl mb-4`}
                  >
                    {dim.icon}
                  </div>
                  <h3 className="font-semibold text-lg text-primary-content mb-2">
                    {dim.title}
                  </h3>
                  <p className="text-sm text-gray-400">{dim.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Developer Rating System */}
        <section className="py-20 px-4 z-10 relative sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <h2 className="font-bold text-center mb-6 text-3xl">
              <span className="bg-clip-text bg-gradient-to-r from-green-400 to-blue-600 text-transparent">
                Intelligent Rating System
              </span>
            </h2>
            <p className="mx-auto text-center mb-12 max-w-3xl text-gray-400">
              Domain excellence-based intelligent evaluation algorithm that breaks away from traditional score tier limitations, rating based on professional performance in each dimension.
            </p>
            <LevelSystemChart />

            {/* Algorithm Description */}
            <div className="bg-gradient-to-br border rounded-xl from-gray-800/50 to-gray-700/30 border-gray-600/50 mt-12 p-6">
              <h3 className="font-semibold text-lg text-primary-content text-center mb-4">
                V4.2 Intelligent Scoring Algorithm Principles
              </h3>
              <div className="text-sm grid gap-6 grid-cols-1 md:grid-cols-3">
                <div>
                  <h4 className="font-medium mb-2 text-green-400">
                    Four-Dimensional Equal Weights
                  </h4>
                  <ul className="space-y-1 text-gray-400">
                    <li>• <strong>Code Architect</strong>: Code creation & architecture</li>
                    <li>• <strong>Community Builder</strong>: Collaboration & community</li>
                    <li>• <strong>Open Source Pioneer</strong>: Influence & leadership</li>
                    <li>• <strong>Innovation Explorer</strong>: Technical exploration</li>
                    <li>• <strong>Weight Distribution</strong>: Each dimension 25%</li>
                  </ul>
                </div>
                <div>
                  <h4 className="font-medium mb-2 text-blue-400">
                    Intelligent Algorithm Features
                  </h4>
                  <ul className="space-y-1 text-gray-400">
                    <li>• <strong>Non-linear Growth</strong>: Early stage has higher value</li>
                    <li>• <strong>Time Factors</strong>: Account age & experience depth</li>
                    <li>• <strong>Quality Metrics</strong>: Efficiency, balance, authenticity</li>
                    <li>• <strong>Anti-farming</strong>: Prevents low-quality contributions</li>
                    <li>• <strong>Precision</strong>: Accurate to 2 decimal places</li>
                  </ul>
                </div>
                <div>
                  <h4 className="font-medium mb-2 text-purple-400">
                    Domain Excellence Evaluation
                  </h4>
                  <ul className="space-y-1 text-gray-400">
                    <li>• <strong>Excellence Standard</strong>: Single dimension score ≥ 80</li>
                    <li>• <strong>Smart Rating</strong>: Based on excellence count</li>
                    <li>• <strong>Professional Recognition</strong>: Developer type traits</li>
                    <li>• <strong>Growth Oriented</strong>: Encourages development</li>
                    <li>• <strong>Dynamic Assessment</strong>: Real-time capability reflection</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Statistics Dashboard */}
        <section className="py-20 px-4 z-10 relative sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <h2 className="font-bold text-center mb-16 text-3xl">
              <span className="bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600 text-transparent">
                Assessment Statistics
              </span>
            </h2>

            <div className="grid gap-6 grid-cols-1 md:grid-cols-4">
              {[
                {
                  title: "Total Assessments",
                  value: "50K+",
                  icon: "👥",
                  color: "from-orange-500 to-orange-600",
                },
                {
                  title: "Average Score",
                  value: "67.5",
                  icon: "📊",
                  color: "from-blue-500 to-blue-600",
                },
                {
                  title: "Top Performers",
                  value: "2.5K",
                  icon: "🏆",
                  color: "from-green-500 to-green-600",
                },
                {
                  title: "Active Users",
                  value: "15K",
                  icon: "⚡",
                  color: "from-purple-500 to-purple-600",
                },
              ].map((stat, index) => (
                <div
                  key={index}
                  className="bg-gradient-to-br border rounded-xl from-gray-900/50 to-gray-800/30 border-gray-700/50 text-center p-6 transition-transform duration-300 backdrop-blur-sm hover:scale-105"
                >
                  <div
                    className={`w-16 h-16 bg-gradient-to-br ${stat.color} rounded-full flex items-center justify-center text-2xl mx-auto mb-4`}
                  >
                    {stat.icon}
                  </div>
                  <div className="font-bold text-primary-content mb-2 text-3xl">
                    {stat.value}
                  </div>
                  <div className="text-sm text-gray-400">{stat.title}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="bg-gradient-to-r border-t from-orange-600/20 via-orange-500/20 to-orange-400/20 border-orange-500/20 py-20 px-4 z-10 relative sm:px-6 lg:px-8">
          <div className="mx-auto text-center max-w-4xl">
            <h2 className="font-bold mb-6 text-3xl">
              <span className="bg-clip-text bg-gradient-to-r from-orange-400 to-orange-600 text-transparent">
                Start Your Assessment Journey
              </span>
            </h2>
            <p className="mx-auto text-xl mb-8 max-w-2xl text-gray-300">
              Discover your developer strengths and growth opportunities
            </p>
            <Link
              to="/#template"
              className="bg-gradient-to-r rounded-xl font-medium from-primary to-primary-focus text-primary-content text-lg py-4 px-8 transition-all duration-300 group relative inline-flex items-center justify-center hover:from-primary hover:to-primary-focus hover:shadow-lg hover:shadow-primary/25 hover:scale-105"
            >
              <span className="z-10 relative">Start Assessment</span>
              <div className="bg-gradient-to-r rounded-xl from-orange-400 to-orange-500 opacity-0 inset-0 transition-opacity duration-300 absolute group-hover:opacity-100"></div>
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
