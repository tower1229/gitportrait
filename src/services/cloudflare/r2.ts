// Cloudflare R2 Object Storage Client for Hono architecture
// Adapted to work with Hono Context bindings (no OpenNext dependency)

// R2 Bucket interface matching Cloudflare Workers API
export interface R2Bucket {
  put(
    key: string,
    value: ArrayBuffer | ReadableStream | string,
    options?: R2PutOptions
  ): Promise<R2Object | null>;
  get(key: string, options?: R2GetOptions): Promise<R2ObjectBody | null>;
  head(key: string): Promise<R2Object | null>;
  delete(key: string | string[]): Promise<void>;
  list(options?: R2ListOptions): Promise<R2Objects>;
}

export interface R2PutOptions {
  httpMetadata?: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
    contentEncoding?: string;
    contentLanguage?: string;
  };
  customMetadata?: Record<string, string>;
  md5?: string;
}

export interface R2GetOptions {
  onlyIf?: R2Conditional;
  range?: R2Range;
}

export interface R2Conditional {
  etagMatches?: string;
  etagDoesNotMatch?: string;
  uploadedBefore?: Date;
  uploadedAfter?: Date;
}

export interface R2Range {
  offset?: number;
  length?: number;
  suffix?: number;
}

export interface R2Object {
  key: string;
  version: string;
  size: number;
  etag: string;
  httpEtag: string;
  checksums: R2Checksums;
  uploaded: Date;
  httpMetadata?: Record<string, string>;
  customMetadata?: Record<string, string>;
}

export interface R2ObjectBody extends R2Object {
  body: ReadableStream;
  bodyUsed: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  json<T>(): Promise<T>;
  blob(): Promise<Blob>;
}

export interface R2Checksums {
  md5?: ArrayBuffer;
}

export interface R2Objects {
  objects: R2Object[];
  truncated: boolean;
  cursor?: string;
  delimitedPrefixes: string[];
}

export interface R2ListOptions {
  limit?: number;
  prefix?: string;
  cursor?: string;
  delimiter?: string;
  include?: ("httpMetadata" | "customMetadata")[];
}

// Config interface
export interface R2Config {
  publicUrl: string;
}

// Upload result interface
export interface ImageUploadResult {
  success: boolean;
  r2Key: string;
  publicUrl: string;
  contentType: string;
  error?: string;
}

/**
 * R2ImageClient - R2 storage client for image management
 *
 * Usage in Hono routes:
 * ```typescript
 * const r2Client = createR2Client(c.env.R2, { publicUrl: c.env.R2_PUBLIC_URL });
 * await r2Client.uploadImage("image-123", buffer, "image/png");
 * ```
 */
export class R2ImageClient {
  private bucket: R2Bucket | null;
  private config: R2Config;

  constructor(bucket: R2Bucket | null, config: R2Config) {
    this.bucket = bucket;
    this.config = config;
  }

  /**
   * Upload image to R2 storage
   */
  async uploadImage(
    imageId: string,
    imageBuffer: ArrayBuffer,
    contentType: string
  ): Promise<ImageUploadResult> {
    try {
      const r2Key = `images/${imageId}`;

      if (!this.bucket) {
        throw new Error("R2 bucket binding not available");
      }

      const result = await this.bucket.put(r2Key, imageBuffer, {
        httpMetadata: {
          contentType: contentType,
          cacheControl: "public, max-age=31536000, immutable",
        },
        customMetadata: {
          uploadedAt: new Date().toISOString(),
          imageId: imageId,
          source: "gitportrait-app",
        },
      });

      if (!result) {
        throw new Error("Failed to upload to R2 - no result returned");
      }

      const publicUrl = `${this.config.publicUrl}/${r2Key}`;

      console.log(`Successfully uploaded image to R2: ${imageId}`);

      return {
        success: true,
        r2Key,
        publicUrl,
        contentType,
      };
    } catch (error) {
      console.error("Error uploading to R2:", error);
      return {
        success: false,
        r2Key: `images/${imageId}`,
        publicUrl: "",
        contentType,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Check if image exists in R2
   */
  async imageExists(imageId: string): Promise<boolean> {
    try {
      if (!this.bucket) return false;

      const r2Key = `images/${imageId}`;
      const object = await this.bucket.head(r2Key);
      return object !== null;
    } catch (error) {
      console.error(`Error checking image existence: ${imageId}`, error);
      return false;
    }
  }

  /**
   * Get public URL for an image
   */
  getImageUrl(imageId: string): string {
    const r2Key = `images/${imageId}`;
    return `${this.config.publicUrl}/${r2Key}`;
  }

  /**
   * Delete image from R2
   */
  async deleteImage(r2Key: string): Promise<boolean> {
    try {
      if (!this.bucket) return false;

      await this.bucket.delete(r2Key);
      console.log(`Successfully deleted from R2: ${r2Key}`);
      return true;
    } catch (error) {
      console.error(`Error deleting from R2: ${r2Key}`, error);
      return false;
    }
  }

  /**
   * Batch delete images from R2
   */
  async batchDeleteImages(imageIds: string[]): Promise<{
    success: boolean[];
    totalDeleted: number;
    errors: string[];
  }> {
    const result = {
      success: new Array(imageIds.length).fill(false),
      totalDeleted: 0,
      errors: [] as string[],
    };

    if (imageIds.length === 0) {
      return result;
    }

    try {
      if (!this.bucket) {
        result.errors.push("R2 bucket not available");
        return result;
      }

      const r2Keys = imageIds.map((id) => `images/${id}`);

      console.log(`🚀 Batch deleting ${imageIds.length} images from R2`);
      const startTime = Date.now();

      await this.bucket.delete(r2Keys);

      const duration = Date.now() - startTime;
      console.log(`✅ Batch delete completed in ${duration}ms`);

      result.success.fill(true);
      result.totalDeleted = imageIds.length;

      console.log(
        `Successfully batch deleted ${imageIds.length} images from R2`
      );
      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      console.error(`Error in batch delete from R2:`, error);
      result.errors.push(`Batch delete failed: ${errorMessage}`);
      return result;
    }
  }

  /**
   * Batch upload images
   */
  async batchUpload(
    images: Array<{
      imageId: string;
      buffer: ArrayBuffer;
      contentType: string;
    }>
  ): Promise<ImageUploadResult[]> {
    const results: ImageUploadResult[] = [];

    // Parallel upload with concurrency limit of 3
    const chunks = this.chunkArray(images, 3);

    for (const chunk of chunks) {
      const chunkResults = await Promise.all(
        chunk.map((img) =>
          this.uploadImage(img.imageId, img.buffer, img.contentType)
        )
      );
      results.push(...chunkResults);
    }

    return results;
  }

  /**
   * Get R2 storage statistics
   */
  async getStorageStats(): Promise<{
    totalImages: number;
    estimatedSize: string;
  }> {
    try {
      if (!this.bucket) {
        return {
          totalImages: 0,
          estimatedSize: "Unknown",
        };
      }

      const listResult = await this.bucket.list({
        prefix: "images/",
        limit: 1000,
      });

      const totalImages = listResult.objects.length;
      const estimatedSize = listResult.objects.reduce(
        (total, obj) => total + obj.size,
        0
      );

      return {
        totalImages,
        estimatedSize: `${(estimatedSize / 1024 / 1024).toFixed(2)} MB`,
      };
    } catch (error) {
      console.error("Error getting storage stats:", error);
      return {
        totalImages: 0,
        estimatedSize: "Unknown",
      };
    }
  }

  /**
   * Get image data from R2
   */
  async getImage(imageId: string): Promise<{
    data: ArrayBuffer;
    contentType: string;
  } | null> {
    try {
      if (!this.bucket) return null;

      const r2Key = `images/${imageId}`;
      const object = await this.bucket.get(r2Key);

      if (!object) return null;

      return {
        data: await object.arrayBuffer(),
        contentType: object.httpMetadata?.contentType || "image/png",
      };
    } catch (error) {
      console.error(`Error getting image: ${imageId}`, error);
      return null;
    }
  }

  /**
   * Check if bucket is available
   */
  isAvailable(): boolean {
    return this.bucket !== null;
  }

  private chunkArray<T>(array: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }
}

/**
 * Type alias for R2 bucket binding from Cloudflare Workers
 * Use this when accepting R2 bindings from Hono context
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyR2Bucket = R2Bucket | any;

/**
 * Factory function to create R2ImageClient from Hono context
 *
 * @param r2Binding - R2 bucket from c.env.R2
 * @param config - Configuration including public URL
 */
export function createR2Client(
  r2Binding?: AnyR2Bucket,
  config?: Partial<R2Config>
): R2ImageClient {
  const fullConfig: R2Config = {
    publicUrl: config?.publicUrl || "",
  };

  if (!fullConfig.publicUrl) {
    console.warn(
      "R2_PUBLIC_URL not configured. Public URLs will not be available."
    );
  }

  return new R2ImageClient(r2Binding || null, fullConfig);
}

// Convenience functions for simple operations
export async function uploadImageToR2(
  r2Binding: R2Bucket,
  publicUrl: string,
  imageId: string,
  imageBuffer: ArrayBuffer,
  contentType: string
): Promise<ImageUploadResult> {
  const client = createR2Client(r2Binding, { publicUrl });
  return client.uploadImage(imageId, imageBuffer, contentType);
}

export async function checkImageInR2(
  r2Binding: R2Bucket,
  imageId: string
): Promise<boolean> {
  const client = createR2Client(r2Binding);
  return client.imageExists(imageId);
}

export function getR2ImageUrl(publicUrl: string, imageId: string): string {
  return `${publicUrl}/images/${imageId}`;
}
