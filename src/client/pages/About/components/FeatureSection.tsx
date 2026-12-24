import { motion } from "framer-motion";
import { Brain, Sparkles, Target } from "lucide-react";

const features = [
    {
        icon: Brain,
        title: "查看贡献轨迹",
        description: "从历年贡献和近 365 天的活跃记录中，看看哪天最忙、最长连续写了多少天代码。",
        color: "from-blue-500 to-cyan-500",
    },
    {
        icon: Sparkles,
        title: "认识你的角色",
        description: "AI 结合你的仓库、常用语言和提交节奏写下人物侧写，用三条具体线索解释选角。",
        color: "from-purple-500 to-pink-500",
    },
    {
        icon: Target,
        title: "定制你的海报",
        description: "选出最想展示的四项数据，保存高清海报，也可以复制链接，和朋友分享。",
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
