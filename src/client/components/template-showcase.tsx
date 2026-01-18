
import { BlurFade } from "./blur-fade";
// Button component replaced with DaisyUI btn class
import { useState, useRef, useEffect, useCallback } from "react";
import { Loader2, X, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { TEMPLATES, TemplateConfig } from "@/constants/templates";

interface TemplateModalProps {
  template: TemplateConfig;
  onClose: () => void;
  onCreate: (value: string) => void;
  isLoading: boolean;
}

function TemplateModal({
  template,
  onClose,
  onCreate,
  isLoading,
}: TemplateModalProps) {
  return (
    <div className="fixed inset-0 w-full z-50 flex items-end sm:items-center justify-center">
      {/* Backdrop with blur effect */}
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Modal Container - VoidZero Style */}
      <div className="absolute left-0 bottom-0 bg-base-100 border-t border-base-300 w-full">
        <div className="mx-auto w-full max-w-4xl h-[600px] overflow-hidden flex items-center flex-col md:flex-row">
          {/* Left side - Content */}
          <div className="flex-1 p-8 flex flex-col justify-between overflow-y-auto">
            <div>
              <h2 className="title-section text-primary mb-8">
                {template.name}
              </h2>
              <p className="text-body text-lg mb-12 min-h-[120px]">
                {template.description}
              </p>
            </div>

            <button
              onClick={() => onCreate(template.value)}
              disabled={isLoading}
              className="btn btn-primary btn-lg w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  Generate Your Card
                  <ArrowRight className="ml-2 h-5 w-5" />
                </>
              )}
            </button>
          </div>

          {/* Right side - Image */}
          <div className="h-full w-auto">
            <img
              src={template.image}
              alt={template.name}
              className="object-contain h-[600px] w-auto"
            />
          </div>
        </div>

        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-2 bg-base-100/80 hover:bg-base-100 border border-base-300 transition-colors shadow-md cursor-pointer"
          aria-label="Close"
        >
          <X className="h-5 w-5 text-primary" />
        </button>
      </div>
    </div>
  );
}

// Auto-scroll container with hover pause and mouse drag support
function AutoScrollContainer({ children }: { children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const animationRef = useRef<number | undefined>(undefined);
  const scrollSpeed = 1; // pixels per frame
  const [contentWidth, setContentWidth] = useState(0);

  // Calculate content width for seamless loop
  useEffect(() => {
    if (scrollRef.current) {
      const width = scrollRef.current.scrollWidth / 2; // Since we duplicate content
      setContentWidth(width);
    }
  }, [children]);

  // Auto-scroll animation with seamless loop
  const animateScroll = useCallback(() => {
    if (!containerRef.current || isHovered || isDragging) {
      animationRef.current = requestAnimationFrame(animateScroll);
      return;
    }

    if (containerRef.current) {
      containerRef.current.scrollLeft += scrollSpeed;

      // Seamless loop: when reaching the duplicated content, jump to original
      if (containerRef.current.scrollLeft >= contentWidth) {
        containerRef.current.scrollLeft = 0;
      }
    }

    animationRef.current = requestAnimationFrame(animateScroll);
  }, [isHovered, isDragging, scrollSpeed, contentWidth]);

  // Mouse drag handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!containerRef.current) return;

    setIsDragging(true);
    setStartX(e.pageX - containerRef.current.offsetLeft);
    setScrollLeft(containerRef.current.scrollLeft);

    // Prevent text selection during drag
    e.preventDefault();
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (!isDragging || !containerRef.current) return;

      const x = e.pageX - containerRef.current.offsetLeft;
      const walk = (x - startX) * 2; // Scroll speed multiplier
      containerRef.current.scrollLeft = scrollLeft - walk;
    },
    [isDragging, startX, scrollLeft]
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Touch handlers for mobile devices
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!containerRef.current) return;

    setIsDragging(true);
    const touch = e.touches[0];
    setStartX(touch.pageX - containerRef.current.offsetLeft);
    setScrollLeft(containerRef.current.scrollLeft);
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!isDragging || !containerRef.current) return;

      const touch = e.touches[0];
      const x = touch.pageX - containerRef.current.offsetLeft;
      const walk = (x - startX) * 2;
      containerRef.current.scrollLeft = scrollLeft - walk;
    },
    [isDragging, startX, scrollLeft]
  );

  const handleTouchEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Start auto-scroll animation
  useEffect(() => {
    animationRef.current = requestAnimationFrame(animateScroll);
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [animateScroll]);

  // Add global mouse event listeners for drag
  useEffect(() => {
    const handleGlobalMouseUp = () => setIsDragging(false);
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (isDragging && containerRef.current) {
        const x = e.pageX - containerRef.current.offsetLeft;
        const walk = (x - startX) * 2;
        containerRef.current.scrollLeft = scrollLeft - walk;
      }
    };

    if (isDragging) {
      document.addEventListener("mousemove", handleGlobalMouseMove);
      document.addEventListener("mouseup", handleGlobalMouseUp);
    }

    return () => {
      document.removeEventListener("mousemove", handleGlobalMouseMove);
      document.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, [isDragging, startX, scrollLeft]);

  return (
    <div
      ref={containerRef}
      className="overflow-x-auto cursor-grab active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
      style={{
        scrollBehavior: isDragging ? "auto" : "smooth",
        WebkitOverflowScrolling: "touch",
        scrollbarWidth: "none", // Firefox
        msOverflowStyle: "none", // IE/Edge
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <div ref={scrollRef} className="flex gap-6 min-w-max px-4">
        {/* Original content */}
        {children}
        {/* Duplicated content for seamless loop */}
        {children}
      </div>
    </div>
  );
}

export function TemplateShowcase() {
  const navigate = useNavigate();
  const [selectedTemplate, setSelectedTemplate] = useState<number | null>(null);
  const [loadingTemplates, setLoadingTemplates] = useState<
    Record<string, boolean>
  >({});

  const handleExploreClick = (index: number) => {
    setSelectedTemplate(index);
  };

  const handleModalClose = () => {
    setSelectedTemplate(null);
  };

  const handleCreateCard = (templateValue: string) => {
    if (loadingTemplates[templateValue]) return;
    setLoadingTemplates((prev) => ({ ...prev, [templateValue]: true }));
    navigate(`/git-card?template=${templateValue}`);
  };

  return (
    <>
      {/* Enhanced Auto-scroll Container */}
      <AutoScrollContainer>
        {TEMPLATES.map((template, index) => (
          <BlurFade key={index} delay={200 * (index + 1)}>
            <div className="group relative bg-base-100 border border-base-300 rounded-lg overflow-hidden w-72 transition-all duration-300 hover:-translate-y-2 hover:border-base-300-strong hover:shadow-xl">
              {/* Gradient Border Glow on Hover */}
              <div className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-r from-primary/20 to-secondary/20 -z-10 blur-sm" />

              {/* Template Image */}
              <div className="relative w-full h-116 overflow-hidden">
                <img
                  src={template.image}
                  alt={template.name}
                  className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-110 origin-top"
                />

                {/* Subtle Dark Overlay for Better Text Readability */}
                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                {/* Template Tag - 右上角显示 */}
                {template.tag && (
                  <div className="absolute top-2 right-2">
                    <div className="px-2 py-1 rounded-lg backdrop-blur-sm border bg-base-100/50 text-primary text-xs font-medium">
                      {template.tag}
                    </div>
                  </div>
                )}
              </div>

              {/* Content Overlay - Hidden by default, shown on hover */}
              <div className="absolute inset-0 bg-gradient-to-t from-base-100/98 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-600 ease-out flex flex-col justify-end">
                <div className="p-4 transform translate-y-6 group-hover:translate-y-0 transition-all duration-600 ease-out">
                  <h3 className="font-bold mb-2 text-primary transform translate-y-2 group-hover:translate-y-0 transition-transform duration-500 delay-100">
                    {template.name}
                  </h3>

                  <p
                    className="text-small mb-4 h-12 overflow-hidden text-base-content/90 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-500 delay-150"
                    title={template.description}
                  >
                    {template.description}
                  </p>

                  {/* Action Buttons */}
                  <div className="flex gap-3 opacity-0 group-hover:opacity-100 transition-all duration-400 delay-300 transform translate-y-2 group-hover:translate-y-0">
                    <button
                      onClick={() => handleExploreClick(index)}
                      className="btn btn-outline btn-secondary btn-sm flex-1"
                    >
                      Preview
                    </button>
                    <button
                      onClick={() => handleCreateCard(template.value)}
                      disabled={loadingTemplates[template.value]}
                      className="btn btn-primary btn-sm flex-1"
                    >
                      {loadingTemplates[template.value] ? (
                        <>
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                          Creating...
                        </>
                      ) : (
                        <>
                          Create
                          <ArrowRight className="ml-1 h-3 w-3" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </BlurFade>
        ))}
      </AutoScrollContainer>

      {/* Enhanced Scroll Indicator */}
      <div className="flex justify-center mt-8">
        <div className="flex items-center gap-2 text-primary/70 text-sm">
          <ArrowRight size={16} className="animate-pulse" />
          <span>
            Scroll or drag to explore more templates • Hover to pause
            auto-scroll
          </span>
        </div>
      </div>


      {/* Template Modal */}
      {selectedTemplate !== null && (
        <TemplateModal
          template={TEMPLATES[selectedTemplate]}
          onClose={handleModalClose}
          onCreate={handleCreateCard}
          isLoading={loadingTemplates[TEMPLATES[selectedTemplate].value]}
        />
      )}
    </>
  );
}
