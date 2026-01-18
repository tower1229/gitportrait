import { Link } from "react-router-dom";
import { HeroSection } from "./components/HeroSection";
import { FeatureSection } from "./components/FeatureSection";
import { StandardSection } from "./components/StandardSection";
import { TechSection } from "./components/TechSection";

export default function AboutPage() {
    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white selection:bg-orange-500/30">
            {/* Dynamic Background */}
            <div className="fixed inset-0 z-0 overflow-hidden">
                <div
                    className="absolute inset-0 bg-cover bg-center opacity-30 mix-blend-screen"
                    style={{ backgroundImage: "url(/images/about_bg.png)" }}
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black via-black/80 to-[#0a0a0a]" />
            </div>

            <main className="relative z-10">
                <HeroSection />
                <FeatureSection />
                <StandardSection />
                <TechSection />

                {/* CTA Section */}
                <section className="relative px-4 py-24 sm:px-6 lg:px-8">
                    <div className="mx-auto max-w-4xl text-center">
                        <h2 className="mb-6 bg-gradient-to-r from-orange-400 to-red-500 bg-clip-text text-4xl font-bold text-transparent">
                            Ready to decode your DNA?
                        </h2>
                        <p className="mx-auto mb-10 max-w-xl text-lg text-gray-400">
                            Join thousands of developers who have discovered their unique strengths and hidden potential with GitPortrait.
                        </p>
                        <Link
                            to="/#template"
                            className="group relative inline-flex items-center justify-center overflow-hidden rounded-full bg-orange-600 px-8 py-4 font-bold text-white shadow-2xl transition-all hover:scale-105 hover:bg-orange-500 hover:shadow-orange-500/25"
                        >
                            <span className="relative z-10">Start Assessment</span>
                            <div className="absolute inset-0 -z-10 translate-y-full bg-gradient-to-r from-yellow-400 to-orange-600 opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100" />
                        </Link>
                    </div>
                </section>
            </main>
        </div>
    );
}
