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
