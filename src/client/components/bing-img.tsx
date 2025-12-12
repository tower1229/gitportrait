import { useState, useEffect, useRef } from "react";
import { useBackgroundStore } from "@/stores";
import Loading from "./loading";

export function BingImg({
  className = "",
  backgroundId,
}: {
  className?: string;
  backgroundId?: string;
}) {
  const [bgUrl, setBgUrl] = useState<string | null>(null);
  const [imageId, setImageId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Use Zustand store for background state
  const setBackgroundId = useBackgroundStore((state) => state.setBackgroundId);

  const controllerRef = useRef<AbortController | null>(null);
  const isMounted = useRef<boolean>(false);

  // Background fetch function
  const fetchBackground = async () => {
    if (import.meta.env.DEV) {
      console.log("🖼️ [BingImg] Starting background fetch");
    }

    // Cancel previous request
    if (controllerRef.current) {
      controllerRef.current.abort();
    }

    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      setIsLoading(true);
      setBgUrl(null);

      const response = await fetch(
        `/api/background${backgroundId ? `?backgroundId=${backgroundId}` : ""}`,
        {
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch background: ${response.status}`);
      }

      // Extract imageId from final URL
      const finalUrl = new URL(response.url);
      const fetchedImageId = finalUrl.searchParams.get("imageId");

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      if (import.meta.env.DEV) {
        console.log("✅ [BingImg] Background loaded successfully:", fetchedImageId);
      }

      // Only update state if component is still mounted
      if (isMounted.current) {
        setBgUrl((prevUrl) => {
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          return url;
        });
        setImageId(fetchedImageId);
        setIsLoading(false);

        // Update background ID in store
        if (fetchedImageId) {
          setBackgroundId(fetchedImageId);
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
  };

  // Fetch background on mount
  useEffect(() => {
    isMounted.current = true;

    if (import.meta.env.DEV) {
      console.log("🔧 [BingImg] Component mounted");
    }

    fetchBackground();

    return () => {
      isMounted.current = false;
      if (import.meta.env.DEV) {
        console.log("🔧 [BingImg] Component unmounted");
      }
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
      // Clean up URL
      if (bgUrl) {
        URL.revokeObjectURL(bgUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return bgUrl ? (
    <img
      src={bgUrl}
      className={className}
      alt="Background image"
      key={bgUrl}
      data-bg-id={imageId}
      id="bg-id"
    />
  ) : (
    <div className={className + " flex items-center justify-center"}>
      <Loading />
    </div>
  );
}
