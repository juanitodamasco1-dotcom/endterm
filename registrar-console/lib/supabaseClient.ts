import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cached: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  cached = createClient(url, anonKey, {
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15000)]);
        const url = new URL(request.url);
        if (window.location.pathname.startsWith("/events") || !url.pathname.startsWith("/rest/v1/")) {
          return fetch(request, { signal });
        }
        const headers = new Headers();
        for (const name of ["content-type", "accept", "prefer", "range", "range-unit"]) {
          const value = request.headers.get(name);
          if (value) headers.set(name, value);
        }
        headers.set("x-registrar-request", "1");
        const response = await fetch("/api/records/" + url.pathname.slice(9) + url.search, {
          method: request.method, headers, signal,
          body: request.body ? await request.text() : undefined,
        });
        if ([401, 403].includes(response.status)) {
          window.dispatchEvent(new Event("registrar-access-denied"));
        }
        return response;
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cached;
}
