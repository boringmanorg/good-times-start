/**
 * "Tandoor closed" (owner, 31 Dec 2026): one tap switches off every dish that needs the tandoor
 * and one tap brings back exactly those. The dishes are switched off with the ordinary
 * `available` switch, so the POS, waiter phones, the QR menu and the cloud all respect it.
 * `settings.tandoorClosed` remembers which dishes this turned off. Pure; tested.
 */
import type { MenuItem, RestaurantSettings } from "./types";

type Dish = Pick<MenuItem, "id" | "name" | "category" | "station" | "available">;

const TANDOOR = /tandoor/i;
/** Made on the tawa even when listed beside the tandoori breads. */
const NOT_TANDOOR = /\b(tawa|parotta)\b/i;

/** Dishes offered in the list: anything in a tandoor section or sent to the tandoor station. */
export function tandoorCandidates<T extends Dish>(menu: T[]): T[] {
  return menu.filter((m) => TANDOOR.test(m.category) || TANDOOR.test(m.station));
}

/**
 * Ticked to begin with: the admin's own choice from last time; else every dish in a tandoor
 * section except tawa breads. A menu with no tandoor section goes by the kitchen station.
 */
export function needsTandoor(m: Dish, menu: Dish[], picks: Record<string, boolean> = {}): boolean {
  const sections = menu.some((d) => TANDOOR.test(d.category));
  return picks[m.id] ?? (TANDOOR.test(sections ? m.category : m.station) && !NOT_TANDOOR.test(m.name));
}

/** Dishes still off because the tandoor is closed; empty when it is open. */
export function closedDishes<T extends Dish>(menu: T[], settings: Pick<RestaurantSettings, "tandoorClosed">): T[] {
  const ids = new Set(settings.tandoorClosed?.ids ?? []);
  return menu.filter((m) => ids.has(m.id) && !m.available);
}

/** What closing changes: only dishes that are on now, so one switched off for another reason stays off afterwards. */
export function closePlan(menu: Dish[], chosen: Set<string>): { ids: string[]; picks: Record<string, boolean> } {
  return {
    ids: menu.filter((m) => chosen.has(m.id) && m.available).map((m) => m.id),
    picks: Object.fromEntries(tandoorCandidates(menu).map((m) => [m.id, chosen.has(m.id)])),
  };
}
