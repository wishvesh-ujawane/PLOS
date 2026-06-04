import { createBrowserClient } from "@supabase/ssr";

/**
 * Supabase client for the browser.
 * Uses the public publishable (anon) key — safe to ship to the client.
 *
 * NOTE: PLOS auth is handled by NextAuth (magic link). This client is
 * intended for Supabase Storage, Realtime, and any RLS-protected queries
 * that we choose to make from the browser later. It is NOT used for auth.
 */
export function getSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
