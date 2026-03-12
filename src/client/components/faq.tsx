
import { BlurFade } from "@/components/blur-fade";
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useTranslation } from "react-i18next";

interface FAQItem {
  question: string;
  answer: string;
}

const fallbackFaqs: FAQItem[] = [
  {
    question: "How does the GitHub integration work?",
    answer:
      "We use GitHub's OAuth API to securely access your public repository data. We only read your contributions, commits, and repository information - we never modify anything in your account.",
  },
  {
    question: "Is my data secure?",
    answer:
      "Yes, we take security seriously. We use OAuth authentication, encrypt all data in transit and at rest, and only access public GitHub information with your explicit permission.",
  },
  {
    question: "What information is analyzed?",
    answer:
      "We analyze your public GitHub contributions including commits, pull requests, issues, repository activity, and collaboration patterns to create comprehensive developer profiles.",
  },
  {
    question: "Can I customize the card design?",
    answer:
      "Yes, you can choose from multiple professional templates and customize colors, fonts, layouts, and branding to match your personal or company style.",
  },
  {
    question: "How often is the data updated?",
    answer:
      "Your card data is updated in real-time when you generate a new card. We fetch the latest information from GitHub each time to ensure accuracy.",
  },
  {
    question: "What export formats are available?",
    answer:
      "You can export your cards as high-quality PNG images, PDF documents, or share them directly via links. All formats maintain professional quality for various use cases.",
  },
];

export function FAQ() {
  const { t } = useTranslation();
  const [openItems, setOpenItems] = useState<number[]>([]);

  const faqs = t("faq.items", {
    returnObjects: true,
    defaultValue: fallbackFaqs,
  }) as FAQItem[];

  const toggleItem = (id: number) => {
    setOpenItems((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <section className="py-20 relative">
      <div className="container-modern">
        {/* Title area */}
        <div className="text-center mb-16">
          <BlurFade delay={100}>
            <h2 className="title-section mb-4 text-primary">
              {t("faq.title", "Frequently Asked Questions")}
            </h2>
          </BlurFade>
          <BlurFade delay={200}>
            <p className="text-neutral-content max-w-2xl mx-auto">
              {t(
                "faq.subtitle",
                "Everything you need to know about GitPortrait"
              )}
            </p>
          </BlurFade>
        </div>

        {/* FAQ list */}
        <div className="max-w-3xl mx-auto space-y-4">
          {faqs.map((faq, index) => (
            <BlurFade key={index} delay={300 + index * 100}>
              <div className="border-b border-base-300 last:border-b-0">
                <button
                  onClick={() => toggleItem(index)}
                  className="w-full py-6 text-left flex items-center justify-between group"
                >
                  <h3 className={`text-lg font-medium transition-colors ${openItems.includes(index) ? 'text-primary' : 'text-base-content group-hover:text-primary'}`}>
                    {faq.question}
                  </h3>
                  <div className="flex items-center justify-center w-8 h-8 bg-base-200 rounded-lg group-hover:bg-base-300 transition-colors">
                    {openItems.includes(index) ? (
                      <ChevronUp className="w-4 h-4 text-base-content" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-base-content" />
                    )}
                  </div>
                </button>

                {openItems.includes(index) && (
                  <div className="pb-6 animate-slide-up">
                    <p className="text-base-content/70 leading-relaxed pr-12">
                      {faq.answer}
                    </p>
                  </div>
                )}
              </div>
            </BlurFade>
          ))}
        </div>

        {/* Contact info */}
        <BlurFade delay={900}>
          <div className="text-center mt-16 pt-16 border-t border-base-300">
            <div className="max-w-2xl mx-auto">
              <h3 className="text-2xl font-bold text-base-content mb-4">
                Still have questions?
              </h3>
              <p className="text-base-content/70 mb-8">
                Can&apos;t find the answer you&apos;re looking for? Please
                chat to our friendly team.
              </p>
              <button className="btn btn-primary btn-lg group">
                Contact Support
                <ChevronDown className="w-4 h-4 ml-2 group-hover:translate-y-1 transition-transform" />
              </button>
            </div>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
