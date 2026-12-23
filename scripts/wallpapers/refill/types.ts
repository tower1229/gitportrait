// Shared contract for the local, pre-publication wallpaper queue.
export const providers = ["bing", "commons", "pexels", "pixabay"] as const;
export type Provider = (typeof providers)[number];
export type Search = { topic: string; query: string };
export type Item = Search & {
  provider: Provider;
  id: string; // Canonical within provider. Bing uses the normalized OHR name.
  page: string; // public provenance, never an authenticated request
  url: string; // public derivative, never an API key
  title?: string;
  author?: string;
  license?: string;
  width?: number;
  height?: number;
};
export type Problem = { error: string; retryAfterMs?: number };
export type Source = {
  // A Commons page boundary is never part of an item, source URL or batch.
  search: (query: Search, start?: string) => Promise<{ items: Item[]; nextStart?: string } | Problem>;
  download: (item: Item) => Promise<{ bytes: Buffer } | Problem>;
};
export type Sources = Partial<Record<Provider, Source>>;
export type Photo = Omit<Item, "url"> & {
  sha256: string;
  width: number;
  height: number;
  file: string; // relative to local storage root
  visual: string;
};
export type Batch = { id: string; photos: Photo[] };
export type History = { ids: string[]; hashes: string[]; visuals: string[] };
export interface Options {
  root: string;
  sources: Sources;
  history: History;
  low: number; // unbatched candidate count
  high: number;
  maxRequests: number; // search + download operations
  maxPerProvider?: Partial<Record<Provider, number>>; // operations in this run
  delayMs: number; // minimum gap between operations per provider
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}
