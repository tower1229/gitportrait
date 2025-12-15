/**
 * Background Image Service Module
 *
 * Provides background image management with:
 * - Multiple image source support (Pexels, Pixabay, Unsplash, Direct)
 * - Weighted random selection
 * - R2 storage with same-origin URLs
 * - KV-based queue management
 */

export {
  createBackgroundService,
  type BackgroundService,
  type BackgroundServiceConfig,
} from "./background-service";

export {
  createImageSourceManager,
  type ImageSourceManager,
} from "./image-source-manager";

export {
  type ImageFetcher,
  createPexelsFetcher,
  createPixabayFetcher,
  createUnsplashFetcher,
  createDirectFetcher,
} from "./image-fetchers";

