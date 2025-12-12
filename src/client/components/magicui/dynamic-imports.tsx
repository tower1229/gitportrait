
import { lazy, Suspense } from "react";

// Lazy load BorderBeam component
const BorderBeamLazy = lazy(() =>
  import("./border-beam").then((mod) => ({ default: mod.BorderBeam }))
);

// Lazy load NumberTicker component
const NumberTickerLazy = lazy(() =>
  import("./number-ticker").then((mod) => ({ default: mod.NumberTicker }))
);

// Lazy load AnimatedGradientText component
const AnimatedGradientTextLazy = lazy(() =>
  import("./animated-gradient-text").then((mod) => ({
    default: mod.AnimatedGradientText,
  }))
);

// Wrapper components with Suspense fallback
export function BorderBeam(props: any) {
  return (
    <Suspense fallback={null}>
      <BorderBeamLazy {...props} />
    </Suspense>
  );
}

export function NumberTicker(props: any) {
  return (
    <Suspense fallback={<span>0</span>}>
      <NumberTickerLazy {...props} />
    </Suspense>
  );
}

export function AnimatedGradientText(props: any) {
  return (
    <Suspense fallback={null}>
      <AnimatedGradientTextLazy {...props} />
    </Suspense>
  );
}
