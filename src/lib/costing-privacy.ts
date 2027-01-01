import { resolvePolicy } from "./role-policy";
import type { Material, MenuItem, RestaurantSettings } from "./types";

/**
 * Recipes and standard ingredient costs belong to dish costing. Ordinary billing needs the
 * dish's selling price and options, and purchase entry needs the item's name and unit, but not
 * these fields. Keep the rule pure so the cloud response, local cache and tests agree.
 */
export function mayHoldCosting(role: string | null | undefined, settings: Pick<RestaurantSettings, "rolePolicy">): boolean {
  if (role === "owner" || role === "manager") return true;
  return role === "cashier" && resolvePolicy(settings.rolePolicy).cashier.actions.dishCosting === "on";
}

export function withoutMenuCosting<T extends MenuItem>(item: T): T {
  const copy = { ...item } as T & { recipe?: unknown; variants?: MenuItem["variants"]; addons?: MenuItem["addons"] };
  delete copy.recipe;
  if (Array.isArray(copy.variants)) copy.variants = copy.variants.map(({ recipe: _recipe, ...option }) => option);
  if (Array.isArray(copy.addons)) copy.addons = copy.addons.map(({ recipe: _recipe, ...option }) => option);
  return copy;
}

export function withoutMaterialCosting<T extends Material>(material: T): T {
  const copy = { ...material } as T & { costPerUnit?: number };
  delete copy.costPerUnit;
  return copy;
}

export function menuHasCosting(item: MenuItem): boolean {
  return item.recipe !== undefined
    || (Array.isArray(item.variants) && item.variants.some((v) => v.recipe !== undefined))
    || (Array.isArray(item.addons) && item.addons.some((a) => a.recipe !== undefined));
}

export function materialHasCosting(material: Material): boolean {
  return material.costPerUnit !== undefined;
}

/** Defence in depth for cached records: a non-admin must not retain an earlier admin's copy. */
export function menuForRole(item: MenuItem, role: string | null | undefined, settings: Pick<RestaurantSettings, "rolePolicy">): MenuItem {
  return mayHoldCosting(role, settings) ? item : withoutMenuCosting(item);
}

export function materialForRole(material: Material, role: string | null | undefined, settings: Pick<RestaurantSettings, "rolePolicy">): Material {
  return mayHoldCosting(role, settings) ? material : withoutMaterialCosting(material);
}
