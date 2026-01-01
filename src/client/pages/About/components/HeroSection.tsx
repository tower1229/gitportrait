import { motion } from "framer-motion";

export const HeroSection = () => {
    return (
        <section className="relative z-10 overflow-hidden px-4 py-32 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl text-center">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6 }}
                >
                    <span className="mb-6 inline-block rounded-full border border-orange-500/30 bg-orange-500/10 px-4 py-1.5 text-sm font-medium text-orange-300 backdrop-blur-md">
                        V4.2 Intelligent Analysis Engine
                    </span>
                </motion.div>

                <motion.h1
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.2 }}
                    className="mb-8 bg-gradient-to-r from-white via-gray-200 to-gray-400 bg-clip-text text-5xl font-bold tracking-tight text-transparent md:text-7xl"
                >
                    Decoding Your <br />
                    <span className="bg-gradient-to-r from-orange-400 via-orange-500 to-red-500 bg-clip-text text-transparent">
                        Developer DNA
                    </span>
                </motion.h1>

                <motion.p
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.4 }}
                    className="mx-auto mb-12 max-w-2xl text-xl text-gray-400"
                >
                    GitPortrait goes beyond simple statistics. We use advanced AI to analyze code quality, architecture patterns, and community impact to generate your unique developer identity.
                </motion.p>
            </div>

            {/* Decorative background elements */}
            <div className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[800px] w-[800px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-500/10 blur-[120px]" />
            <div className="pointer-events-none absolute left-1/4 top-1/4 -z-10 h-[600px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500/5 blur-[100px]" />
        </section>
    );
};
