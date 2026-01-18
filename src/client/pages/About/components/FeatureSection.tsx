import { motion } from "framer-motion";
import { Brain, Sparkles, Target } from "lucide-react";

const features = [
    {
        icon: Brain,
        title: "Deep Analysis",
        description: "Multi-dimensional code analysis engine that understands not just lines of code, but architectural decisions and complexity.",
        color: "from-blue-500 to-cyan-500",
    },
    {
        icon: Sparkles,
        title: "AI Insight",
        description: "Generative AI transforms raw data into meaningful narratives, identifying your unique strengths and growth areas.",
        color: "from-purple-500 to-pink-500",
    },
    {
        icon: Target,
        title: "Smart Prediction",
        description: "Evaluation model trained on millions of profiles to accurately assess your capability level and potential trajectory.",
        color: "from-orange-500 to-red-500",
    },
];

export const FeatureSection = () => {
    return (
        <section className="relative px-4 py-24 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
                <div className="grid gap-8 md:grid-cols-3">
                    {features.map((feature, index) => (
                        <motion.div
                            key={index}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.5, delay: index * 0.1 }}
                            className="group relative overflow-hidden rounded-2xl border border-white/5 bg-white/5 p-8 backdrop-blur-sm transition-colors hover:border-white/10 hover:bg-white/10"
                        >
                            <div
                                className={`mb-6 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br ${feature.color} text-white shadow-lg`}
                            >
                                <feature.icon className="h-6 w-6" />
                            </div>
                            <h3 className="mb-3 text-xl font-semibold text-white">
                                {feature.title}
                            </h3>
                            <p className="text-gray-400 leading-relaxed">
                                {feature.description}
                            </p>

                            {/* Hover Glow Effect */}
                            <div className="absolute -right-12 -top-12 h-32 w-32 rounded-full bg-white/5 blur-[50px] transition-opacity group-hover:opacity-100" />
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    );
};
