import { createBrowserClient, createServerClient } from "@supabase/ssr";
import type { Database } from "./types";

export type { Database };

// Tipe diturunkan dari signature supaya tidak bergantung pada nama tipe
// yang diekspor oleh versi @supabase/ssr tertentu.
type ServerOptions = NonNullable<Parameters<typeof createServerClient>[2]>;
export type AppCookieOptions = ServerOptions["cookieOptions"];
export type ServerCookies = ServerOptions["cookies"];

export type SupabaseEnv = { url: string; anonKey: string };

export function createBrowserSupabase(
  env: SupabaseEnv,
  cookieOptions?: AppCookieOptions,
) {
  return createBrowserClient<Database>(env.url, env.anonKey, { cookieOptions });
}

export function createServerSupabase(
  env: SupabaseEnv,
  cookies: ServerCookies,
  cookieOptions?: AppCookieOptions,
) {
  return createServerClient<Database>(env.url, env.anonKey, {
    cookies,
    cookieOptions,
  });
}
