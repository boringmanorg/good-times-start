import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/lib/cloud-auth-middleware";

/** Private import data: authorization happens before the recipe module loads. */
export const getTabMenuImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireTabMenuAccess } = await import("./tab-menu-access.server");
    await requireTabMenuAccess(context.supabase, context.userId);
    const { TAB_CATEGORIES, TAB_MATERIALS, TAB_MENU } = await import("@/data/tab-bistro.server");
    const { withoutRecipes } = await import("./menu-logic");
    // Dishes, portions, prices and purchase items only: the sample recipes are not the outlet's.
    return { TAB_CATEGORIES, TAB_MATERIALS, TAB_MENU: TAB_MENU.map(withoutRecipes) };
  });