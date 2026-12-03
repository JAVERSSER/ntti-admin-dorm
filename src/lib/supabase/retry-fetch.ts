const RETRY_DELAYS_MS = [300, 1000];

/**
 * fetch for Supabase clients that retries reads (GET/HEAD) when the request
 * fails before any response arrives ("TypeError: fetch failed": network blip,
 * DNS, sleep/wake). HTTP errors are returned as-is, and writes are never
 * retried, so a change is never applied twice.
 */
export const retryingFetch: typeof fetch = async (input, init) => {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const retries = method === "GET" || method === "HEAD" ? RETRY_DELAYS_MS : [];
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      if (attempt >= retries.length || init?.signal?.aborted) throw error;
      console.warn(`[supabase] ${method} failed (${(error as Error).message}), retrying`);
      await new Promise((resolve) => setTimeout(resolve, retries[attempt]));
    }
  }
};
