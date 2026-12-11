import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/lib/cloud-auth-middleware";

/** The signed-in person's roles, read from the cloud as that person and signed by the server. */
export const getStaffGrant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("restaurant_members")
      .select("restaurant_id, role").eq("user_id", context.userId);
    if (error) throw new Error("Couldn't read your access. Try again.");
    const roles: Record<string, string> = {};
    for (const row of data ?? []) roles[row.restaurant_id] = row.role;
    const { signGrant } = await import("./staff-grant.server");
    return signGrant(context.userId, roles);
  });
