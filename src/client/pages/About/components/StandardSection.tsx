import { motion } from "framer-motion";
import { Code2, Users, Star, Rocket } from "lucide-react";

const dimensions = [
    {
        title: "Code Architect",
        icon: Code2,
        description: "Code creation and architecture capabilities",
        color: "from-blue-500 to-blue-600",
    },
    {
        title: "Community Builder",
        icon: Users,
        description: "Collaboration and community building",
        color: "from-green-500 to-green-600",
    },
    {
        title: "Open Source Pioneer",
        icon: Star,
        description: "Open source influence and leadership",
        color: "from-yellow-500 to-yellow-600",
    },
    {
        title: "Innovation Explorer",
        icon: Rocket,
        description: "Technical exploration and learning",
        color: "from-purple-500 to-purple-600",
    },
];

const levels = [
    {
        level: "S",
        title: "Elite Contributor",
        criteria: "3-4 dimensions outstanding (≥80)",
        desc: "Outstanding performance across multiple dimensions, top 5% of users.",
        color: "border-yellow-500/50 bg-yellow-500/10 text-yellow-500",
    },
    {
        level: "A",
        title: "Dual-Domain Expert",
        criteria: "2 dimensions outstanding",
        desc: "Professional level achieved in two core dimensions, top 20% of users.",
        color: "border-gray-300/50 bg-gray-300/10 text-gray-300",
    },
    {
        level: "B",
        title: "Specialized / Potential",
        criteria: "1 dimension >80 OR Score >60",
        desc: "Professional strength in specific areas or balanced potential.",
        color: "border-orange-500/50 bg-orange-500/10 text-orange-500",
    },
    {
        level: "C",
        title: "Growing Contributor",
        criteria: "Score <60",
        desc: "Building contribution trajectory, starting the journey.",
        color: "border-gray-600/50 bg-gray-600/10 text-gray-400",
    },
];

export const StandardSection = () => {
    return (
        <section className="relative overflow-hidden bg-black/20 px-4 py-24 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    className="mb-16 text-center"
                >
                    <h2 className="mb-4 text-3xl font-bold text-white md:text-4xl">
                        Based on <span className="text-orange-500">V4.2 Standard</span>
                    </h2>
                    <p className="mx-auto max-w-2xl text-gray-400">
                        A scientific multi-dimensional analysis model where each dimension carries equal weight (25%), using non-linear growth models to ensure fair assessment.
                    </p>
                </motion.div>

                {/* 4 Dimensions */}
                <div className="mb-20 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                    {dimensions.map((dim, index) => (
                        <motion.div
                            key={index}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: index * 0.1 }}
                            className="group relative overflow-hidden rounded-xl border border-white/10 p-6 transition-all hover:-translate-y-1 hover:border-white/20 hover:bg-white/5"
                        >
                            <div
                                className={`mb-4 inline-flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br ${dim.color} text-white shadow-lg`}
                            >
                                <dim.icon className="h-6 w-6" />
                            </div>
                            <h3 className="mb-2 text-lg font-bold text-white">{dim.title}</h3>
                            <p className="text-sm text-gray-400">{dim.description}</p>
                        </motion.div>
                    ))}
                </div>

                {/* Level System */}
                <div className="rounded-2xl border border-white/10 bg-white/5 p-8 backdrop-blur-md">
                    <h3 className="mb-8 text-center text-xl font-semibold text-white">Intelligent Rating Tiers</h3>
                    <div className="grid gap-4 md:grid-cols-4">
                        {levels.map((lvl, index) => (
                            <motion.div
                                key={index}
                                initial={{ opacity: 0, scale: 0.95 }}
                                whileInView={{ opacity: 1, scale: 1 }}
                                viewport={{ once: true }}
                                transition={{ delay: index * 0.1 }}
                                className={`flex flex-col rounded-xl border p-4 ${lvl.color}`}
                            >
                                <div className="mb-2 text-4xl font-bold">{lvl.level}</div>
                                <div className="mb-1 font-bold">{lvl.title}</div>
                                <div className="mb-2 text-xs opacity-80">{lvl.criteria}</div>
                                <div className="text-xs opacity-60">{lvl.desc}</div>
                            </motion.div>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
};
