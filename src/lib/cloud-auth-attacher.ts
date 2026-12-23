// Registered in src/start.ts: sends the signed-in person's token with every server function call.
import { createMiddleware } from "@tanstack/react-start";

export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  // Loaded on first use: this file is in the entry every page downloads, and the website never needs the cloud client.
  const { supabase } = await import("./supabase-app");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
});
