import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Request cache Map
const pendingRequests = new Map<string, Promise<Response>>();

/**
 * Generate a unique key for a request
 */
const generateRequestKey = (
  input: RequestInfo | URL,
  init: RequestInit = {}
): string => {
  const url = typeof input === "string" ? input : input.toString();
  const method = init.method || "GET";
  const body = init.body ? JSON.stringify(init.body) : "";
  return `${method}:${url}:${body}`;
};

/**
 * Fetch with auth wrapper, automatically includes credentials and supports request deduplication
 * @param input fetch url or Request
 * @param init fetch options
 */
export const fetchWithAuth = async (
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> => {
  const requestKey = generateRequestKey(input, init);

  // If the same request is in progress, return the existing Promise
  if (pendingRequests.has(requestKey)) {
    // Clone response to allow multiple consumers
    return pendingRequests
      .get(requestKey)!
      .then((response) => response.clone());
  }

  const fetchPromise = (async () => {
    try {
      const response = await fetch(input, {
        credentials: "include",
        ...init,
        headers: {
          "Content-Type": "application/json",
          ...init.headers,
        },
      });

      if (!response.ok) {
        let errorPayload: { message?: string } = {};
        try {
          errorPayload = await response.json();
        } catch {
          // JSON parsing failed, use default error
        }
        throw new Error(errorPayload.message || "Request failed");
      }

      return response;
    } finally {
      // Remove from cache when request completes
      pendingRequests.delete(requestKey);
    }
  })();

  // Add new request to cache
  pendingRequests.set(requestKey, fetchPromise);
  return fetchPromise;
};

/**
 * Format a date with the specified format pattern
 */
export const formatDate = (format: string, date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();

  const pad = (n: number, length: number = 2): string =>
    String(n).padStart(length, "0");

  const replacements: Record<string, string> = {
    YYYY: String(year),
    YY: String(year).slice(-2),
    MM: pad(month),
    M: String(month),
    DD: pad(day),
    D: String(day),
    HH: pad(hours),
    H: String(hours),
    hh: pad(hours % 12 || 12),
    h: String(hours % 12 || 12),
    mm: pad(minutes),
    m: String(minutes),
    ss: pad(seconds),
    s: String(seconds),
    A: hours >= 12 ? "PM" : "AM",
    a: hours >= 12 ? "pm" : "am",
  };

  return format.replace(
    /YYYY|YY|MM|M|DD|D|HH|H|hh|h|mm|m|ss|s|A|a/g,
    (match) => replacements[match] || match
  );
};
