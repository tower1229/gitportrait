import { motion } from "framer-motion";
import { Code2, Users, Star, Rocket } from "lucide-react";

const dimensions = [
    {
        title: "代码提交",
        icon: Code2,
        description: "提交频率、代码产出和仓库贡献",
        color: "from-blue-500 to-blue-600",
    },
    {
        title: "社区协作",
        icon: Users,
        description: "拉取请求、议题和代码审查",
        color: "from-green-500 to-green-600",
    },
    {
        title: "开源影响力",
        icon: Star,
        description: "项目收获的星标、派生和关注",
        color: "from-yellow-500 to-yellow-600",
    },
    {
        title: "技术探索",
        icon: Rocket,
        description: "编程语言的多样性和持续学习情况",
        color: "from-purple-500 to-purple-600",
    },
];

const levels = [
    {
        level: "S",
        title: "多项突出",
        criteria: "至少三项达到 80 分",
        desc: "在多个方向都有突出表现。",
        color: "border-yellow-500/50 bg-yellow-500/10 text-yellow-500",
    },
    {
        level: "A",
        title: "双项突出",
        criteria: "两项达到 80 分",
        desc: "有两个明显的优势方向。",
        color: "border-gray-300/50 bg-gray-300/10 text-gray-300",
    },
    {
        level: "B",
        title: "单项突出",
        criteria: "一项达到 80 分",
        desc: "在一个方向上表现突出。",
        color: "border-orange-500/50 bg-orange-500/10 text-orange-500",
    },
    {
        level: "C",
        title: "稳步发展",
        criteria: "最高分达到 60 分，低于 80 分",
        desc: "已有一定积累，可以继续拓展。",
        color: "border-blue-500/50 bg-blue-500/10 text-blue-300",
    },
    {
        level: "D",
        title: "起步积累",
        criteria: "各项均低于 60 分",
        desc: "目前可见的贡献记录较少。",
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
                        如何计算<span className="text-orange-500">四维评分</span>
                    </h2>
                    <p className="mx-auto max-w-2xl text-gray-400">
                        每个维度满分 100 分，在总分中各占 25%。等级取决于各维度的得分，尤其是达到 80 分的项目数。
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
                    <h3 className="mb-8 text-center text-xl font-semibold text-white">等级说明</h3>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
