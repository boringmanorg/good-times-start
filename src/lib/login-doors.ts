/**
 * The sign-in page ("door"). Only Restaurant POS has one: /restaurantpos (old /login and
 * /restaurant/login redirect here). Hostel, Hotel, Resort and Tourism POS appear on the website
 * only (Hostel as a pilot); they have no app and no sign-in (owner, 3 Dec 2026).
 * Pure apart from the remembered door; tested in login-doors.test.ts.
 */
import type { AppKind } from "@/lib/staff-login-logic";

export type Door = "restaurant_pos";
export type DoorPath = "/restaurantpos";

export interface DoorInfo {
  product: Door;
  path: DoorPath;
  name: string;
  open: boolean;
  /** The apps this door offers, in order. */
  apps: AppKind[];
  appNames: Partial<Record<AppKind, { name: string; for: string }>>;
  pitch: string;
  pitchBody: string;
  /** The model's page on the website. */
  site: string;
}

export const DOORS: Record<Door, DoorInfo> = {
  restaurant_pos: {
    product: "restaurant_pos", path: "/restaurantpos", name: "Restaurant POS", open: true, site: "/restaurant-pos",
    apps: ["manager", "pos", "waiter"], appNames: {},
    pitch: "Billing your restaurant will love.",
    pitchBody: "POS Manager for the owner, POS Billdesk for the counter, Waiter Pro for the floor. Orders flow between them live.",
  },
};

export const DOOR_LIST: DoorInfo[] = Object.values(DOORS);

/** Every outlet signs in at Restaurant POS. */
export function doorOf(_product?: string | null): Door {
  return "restaurant_pos";
}

export const doorPathFor = (_product?: string | null): DoorPath => DOORS.restaurant_pos.path;

/** Where an app opens. */
export function homeFor(_door: Door, app: AppKind): "/dashboard" | "/tables" | "/waiter" {
  return app === "pos" ? "/tables" : app === "waiter" ? "/waiter" : "/dashboard";
}

/** Products with no app: their logins can't sign in (Hostel POS is a website-only pilot). */
const NO_APP = new Set(["hostel_pos", "hotel_pos", "resort_pos", "tourism_pos"]);

/** The message shown when someone signs in at the wrong door; null when the door is right. */
export function wrongDoorMessage(_at: Door, products: (string | null | undefined)[]): string | null {
  if (products.length === 0 || products.some((p) => !p || !NO_APP.has(p))) return null;
  return "This login is for a POS model that has no app yet. Ask XTSY for a Restaurant POS login.";
}

const KEY = "xtsy-door";

/** Remember the door this device signs in at, so signing out comes back to it. */
export function rememberDoor(door: Door): void {
  try { window.localStorage.setItem(KEY, door); } catch { /* private mode: fall back to Restaurant POS */ }
}

/** The sign-in page to come back to. */
export function signInPath(): DoorPath {
  return DOORS.restaurant_pos.path;
}
