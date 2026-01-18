import { motion } from "framer-motion";
import { Cloud, Zap, Cpu, Layers } from "lucide-react";

const techStack = [
    {
        name: "Cloudflare Workers",
        icon: Cloud,
        desc: "Edge-native execution",
    },
    {
        name: "Hono",
        icon: Zap,
        desc: "Ultrafast web framework",
    },
    {
        name: "React 19",
        icon: Layers,
        desc: "Modern UI library",
    },
    {
        name: "TypeScript",
        icon: Cpu,
        desc: "Type-safe development",
    },
];

export const TechSection = () => {
    return (
        <section className="px-4 py-24 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
                <motion.div
                    initial={{ opacity: 0 }}
                    whileInView={{ opacity: 1 }}
                    viewport={{ once: true }}
                    className="rounded-3xl bg-gradient-to-r from-orange-900/20 to-purple-900/20 px-6 py-12 backdrop-blur-3xl sm:px-12 sm:py-16"
                >
                    <div className="text-center">
                        <h2 className="mb-8 text-2xl font-bold text-white">Built on the Edge</h2>
                        <div className="flex flex-wrap justify-center gap-8 md:gap-16">
                            {techStack.map((tech, index) => (
                                <motion.div
                                    key={index}
                                    initial={{ opacity: 0, y: 10 }}
                                    whileInView={{ opacity: 1, y: 0 }}
                                    viewport={{ once: true }}
                                    transition={{ delay: index * 0.1 }}
                                    className="flex flex-col items-center gap-3 transition-opacity hover:opacity-80"
                                >
                                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white">
                                        <tech.icon className="h-6 w-6" />
                                    </div>
                                    <div className="text-sm font-medium text-gray-300">{tech.name}</div>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                </motion.div>
            </div>
        </section>
    );
};
