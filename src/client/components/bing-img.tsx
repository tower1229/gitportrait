import { useState, useEffect, useRef, useCallback } from "react";
import { useBackgroundStore } from "@/stores";
import Loading from "./loading";

export function BingImg({
  className = "",
  backgroundId,
  templateType,
}: {
  className?: string;
  backgroundId?: string;
  templateType: string;
}) {
  const [bgUrl, setBgUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Track what image is currently displayed to prevent redundant fetches
  const displayedImageIdRef = useRef<string | null>(null);

  // Use Zustand store for background state
  const setBackgroundId = useBackgroundStore((state) => state.setBackgroundId);

  const controllerRef = useRef<AbortController | null>(null);
  const isMounted = useRef<boolean>(false);

  // Determine if we need to fetch based on backgroundId prop
  const shouldFetch = useCallback((propBackgroundId: string | undefined): boolean => {
    // Refresh request (temporary ID) - always fetch new random background
    if (propBackgroundId?.startsWith("refresh-")) {
      if (import.meta.env.DEV) {
        console.log("🔄 [BingImg] Refresh requested for template:", templateType);
      }
      return true;
    }

    // No prop and nothing displayed yet - fetch initial random background
    if (!propBackgroundId && !displayedImageIdRef.current) {
      if (import.meta.env.DEV) {
        console.log("🆕 [BingImg] Initial load - fetching random background for template:", templateType);
      }
      return true;
    }

    // Specific ID requested and different from what's displayed - fetch that ID
    if (propBackgroundId && propBackgroundId !== displayedImageIdRef.current) {
      if (import.meta.env.DEV) {
        console.log("🔀 [BingImg] Different backgroundId requested:", propBackgroundId, "current:", displayedImageIdRef.current, "template:", templateType);
      }
      return true;
    }

    // Same ID as displayed or no change needed - skip fetch
    if (import.meta.env.DEV) {
      console.log("⏭️ [BingImg] Skip fetch - already displaying:", displayedImageIdRef.current, "template:", templateType);
    }
    return false;
  }, [templateType]);

  // Background fetch function
  const fetchBackground = useCallback(async (requestedId: string | undefined) => {
    if (import.meta.env.DEV) {
      console.log("🖼️ [BingImg] Starting background fetch for:", requestedId || "random", "template:", templateType);
    }

    // Cancel previous request
    if (controllerRef.current) {
      controllerRef.current.abort();
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      setIsLoading(true);

      // Build URL: for refresh requests, don't pass backgroundId (get random)
      // For specific IDs, pass the backgroundId to get that exact image
      const isRefreshRequest = requestedId?.startsWith("refresh-");
      let queryParam = "";
      if (isRefreshRequest) {
        // Add refresh parameter and timestamp to bypass browser cache
        queryParam = `?refresh=true&_t=${Date.now()}`;
      } else if (requestedId) {
        queryParam = `?backgroundId=${requestedId}`;
      }

      // Fetch background - API returns either:
      // 1. 302 redirect to same-origin /api/background/image/:id (production)
      // 2. 200 with SVG content (development mock)
      // Both cases set Image-Id header on the final response
      // For refresh requests, use no-cache to bypass browser cache and ensure new image
      const fetchOptions: RequestInit = {
        signal: controller.signal,
        cache: isRefreshRequest ? "no-cache" : "default",
      };

      const response = await fetch(`/api/background${queryParam}`, fetchOptions);

      if (!response.ok) {
        throw new Error(`Failed to fetch background: ${response.status}`);
      }

      // Extract imageId from response headers
      // The /api/background/image/:id endpoint sets Image-Id header
      const headerImageId = response.headers.get("Image-Id");
      const fetchedImageId = headerImageId || `bg-${Date.now().toString(36)}`;

      if (import.meta.env.DEV) {
        console.log("📦 [BingImg] Response received, Image-Id:", fetchedImageId, "(from header:", !!headerImageId, ") template:", templateType);
      }

      const imageBlob = await response.blob();
      const url = URL.createObjectURL(imageBlob);


      // Only update state if component is still mounted
      if (isMounted.current) {
        setBgUrl((prevUrl) => {
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          return url;
        });

        // Update displayed ID ref
        displayedImageIdRef.current = fetchedImageId;
        setIsLoading(false);

        // Update background ID in store for this specific template
        setBackgroundId(templateType, fetchedImageId);
        if (import.meta.env.DEV) {
          console.log("🔗 [BingImg] Updated backgroundId in store for template:", templateType, "id:", fetchedImageId);
        }
      } else {
        // Clean up URL if component unmounted
        URL.revokeObjectURL(url);
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") {
        if (import.meta.env.DEV) {
          console.log("🔄 [BingImg] Request aborted");
        }
        return;
      }
      console.error("Error fetching background URL:", error);
      if (isMounted.current) {
        setIsLoading(false);
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }, [setBackgroundId, templateType]);

  // Fetch background on mount and when backgroundId changes
  useEffect(() => {
    isMounted.current = true;

    if (import.meta.env.DEV) {
      console.log("🔧 [BingImg] Effect triggered, backgroundId prop:", backgroundId, "displayed:", displayedImageIdRef.current, "template:", templateType);
    }

    // Only fetch if needed
    if (shouldFetch(backgroundId)) {
      fetchBackground(backgroundId);
    }

    return () => {
      isMounted.current = false;
      if (import.meta.env.DEV) {
        console.log("🔧 [BingImg] Component unmounted");
      }
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
    };
  }, [backgroundId, shouldFetch, fetchBackground, templateType]);

  // Cleanup URL on unmount
  useEffect(() => {
    return () => {
      if (bgUrl) {
        URL.revokeObjectURL(bgUrl);
      }
    };
  }, [bgUrl]);

  return bgUrl ? (
    <img
      src={bgUrl}
      className={className}
      alt="Background image"
      key={bgUrl}
      data-bg-id={displayedImageIdRef.current}
      data-template={templateType}
      id="bg-id"
    />
  ) : (
    <div className={className + " flex items-center justify-center"}>
      <Loading />
    </div>
  );
}
