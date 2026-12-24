/**
 * Zustand stores barrel export
 *
 * Import stores from this file:
 * import { useBackgroundStore, useShareLinksStore } from "@/stores";
 */

export { useBackgroundStore } from "./background-store";
export {
  useShareLinksStore,
  generateShareLink,
  loadShareLinks,
  type ShareLinkResponse,
} from "./share-links-store";
