# Implementation Plan - About Page Redesign

## Goal Description

Redesign the About page to transform it from a dry instruction manual into a compelling brand story page. This involves upgrading the visual aesthetics with Framer Motion animations, Glassmorphism effects, and refactoring the information architecture to better communicate the "AI Insight" value proposition.

## User Review Required

> [!NOTE]
> This plan involves a significant visual overhaul. I will interpret "Glassmorphism" and "Rich Aesthetics" using standard Tailwind utilities and CSS backdrop-filters.

> [!IMPORTANT]
> Since no new image assets were provided, I will use CSS gradients, SVGs, and the existing `about_bg.png` to create the visual effects.

## Proposed Changes

### Client Structure Refactoring

Create a dedicated directory for the About page components to improve maintainability.

#### [NEW] `src/client/pages/About/`

- Directory to contain all About page specific components.

#### [NEW] `src/client/pages/About/components/HeroSection.tsx`

- Implements the "Decoding Your Developer DNA" hero section.
- Features staged fade-in animations using Framer Motion.

#### [NEW] `src/client/pages/About/components/FeatureSection.tsx`

- Visualizes the "The Intelligence" (Deep Analysis, Insight, Prediction).
- Uses a staggered layout or grid with icon illustrations.

#### [NEW] `src/client/pages/About/components/StandardSection.tsx`

- Refactors the existing "Four Dimensions" and "Level System".
- Implements the interactive cards with hover glow effects.
- Visualizes the S/A/B/C grading scale more intuitively (e.g., progress bars or pyramids).

#### [NEW] `src/client/pages/About/components/TechSection.tsx`

- Displays the "Built on the Edge" technology stack (Hono, Workers, React).
- Uses logo placeholders (lucide-react icons or text badges) if SVG logos are not available.

#### [NEW] `src/client/pages/About/index.tsx`

- Main entry point assembling all sections.
- Manages global page layout and background effects.

#### [MODIFY] `src/client/pages/About.tsx`

- This file will be replaced/moved to `src/client/pages/About/index.tsx` or simply updated to import the new components if we want to keep the route pointing to this file.
- **Decision**: I will modify `src/client/pages/About.tsx` to remain the route entry, but it will import and render the new structure.

### Assets & Styling

- Use `framer-motion` for scroll reveals (already in dependencies).
- Use `backdrop-filter: blur()` for Glassmorphism.
- Use Tailwind for gradients and layout.

## Verification Plan

### Automated Tests

- Since this is a visual redesign, automated functional tests are limited.
- Ensure the route `/about` loads without crashing (`yarn dev`).

### Manual Verification

- **Visual Check**: Verify animations trigger smoothly on scroll.
- **Responsiveness**: Check layout on mobile (375px width) and desktop.
- **Content**: Verify the 4 dimensions and rating criteria match the V4.2 sorting logic.
- **Performance**: Ensure no scroll jank.
