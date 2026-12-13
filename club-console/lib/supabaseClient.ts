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
        if (process.env.NEXT_PUBLIC_EMAIL_ENABLED !== "true" || request.method === "GET" ||
            !["/rest/v1/clubs", "/rest/v1/club_events"].includes(url.pathname)) return fetch(request, { signal });
        const response = await fetch("/api/records/" + url.pathname.slice(9) + url.search, {
          method: request.method, signal, headers: { "Content-Type": "application/json", "x-club-request": "1" },
          body: request.body ? await request.text() : undefined,
        });
        if (response.status === 401) window.dispatchEvent(new Event("club-session-ended"));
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
