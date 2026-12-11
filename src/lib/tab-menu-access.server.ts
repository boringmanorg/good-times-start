import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Authorize against the caller's actual membership, never a browser role. */
export async function requireTabMenuAccess(client: Pick<SupabaseClient<Database>, "from">, userId: string): Promise<void> {
  const { data, error } = await client.from("restaurant_members")
    .select("role, restaurants(slug)").eq("user_id", userId).limit(100);
  if (error || !(data ?? []).some((row) =>
    (row.role === "owner" || row.role === "manager") && row.restaurants?.slug === "tab-bistro")) {
    throw new Error("Only the TAB Bistro owner or manager can load this menu.");
  }
}