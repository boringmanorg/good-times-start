// Signed-in server functions: checks the caller's token against the POS database and hands the
// handler a connection that acts as that person (row security applies).
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { CLOUD_PUBLISHABLE_KEY, CLOUD_URL, cloudFetch } from "./cloud-config";

export const requireSupabaseAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const header = getRequest()?.headers?.get("authorization");
  if (!header) throw new Error("Unauthorized: No authorization header provided");
  if (!header.startsWith("Bearer ")) throw new Error("Unauthorized: Only Bearer tokens are supported");
  const token = header.slice("Bearer ".length);
  if (token.split(".").length !== 3) throw new Error("Unauthorized: Invalid token");

  const supabase = createClient<Database>(CLOUD_URL, CLOUD_PUBLISHABLE_KEY, {
    global: { fetch: cloudFetch(CLOUD_PUBLISHABLE_KEY), headers: { Authorization: `Bearer ${token}` } },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims) throw new Error("Unauthorized: Invalid token");
  if (!data.claims.sub) throw new Error("Unauthorized: No user ID found in token");
  return next({ context: { supabase, userId: data.claims.sub, claims: data.claims } });
});
