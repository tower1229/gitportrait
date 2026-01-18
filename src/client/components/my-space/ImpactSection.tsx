/**
 * ImpactSection Component
 *
 * PRD-07: Results area.
 * v1.1: PV Analysis Panel
 */

import type { ShareLinkItem } from "../../hooks/use-share-links";
import { PVAnalysisPanel } from "./PVAnalysisPanel";

interface ImpactSectionProps {
  // Share links (for PV analysis panel status/actions)
  links: ShareLinkItem[];
  linksLoading: boolean;
  linksError: Error | null;
}

export function ImpactSection({ links, linksLoading, linksError }: ImpactSectionProps) {
  return (
    <div className="grid grid-cols-1 gap-4">
      {/* PV Analysis Panel (v1.1) */}
      <PVAnalysisPanel
        links={links}
        linksLoading={linksLoading}
        linksError={linksError}
      />
    </div>
  );
}
