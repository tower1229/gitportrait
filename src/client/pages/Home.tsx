import { TemplateShowcase } from "../components/template-showcase";
import { Hero } from "../components/hero";
import { HowItWorks } from "../components/how-it-works";
import { WhyChoose } from "../components/why-choose";
import { FAQ } from "../components/faq";

export default function HomePage() {
  return (
    <>
      {/* Modern background */}
      <div className="relative min-h-screen bg-modern">
        {/* Modern grid background */}
        <div className="fixed inset-0 opacity-[0.02] pointer-events-none bg-grid-modern" />

        {/* Hero section */}
        <Hero />

        {/* Template showcase section */}
        <section id="themes" className="py-20 relative">
          <div className="container-modern">
            <div className="text-center mb-16">
              <h2 className="title-section mb-4 text-primary">Card Styles</h2>
              <p className="text-neutral-content max-w-2xl mx-auto">
                Provide multiple beautiful social card templates
              </p>
            </div>
            <TemplateShowcase />
          </div>
        </section>

        {/* How it works section */}
        <HowItWorks />

        {/* Why choose section */}
        <WhyChoose />

        {/* FAQ section */}
        <FAQ />
      </div>
    </>
  );
}
