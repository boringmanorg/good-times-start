/*
 * Business models of Restaurant POS (owner, 11 Dec 2026). Each outlet runs one model, chosen by
 * the XTSY super admin when onboarding and changed only by them (cloud trigger guard_outlet_model).
 * The model decides how the apps open and what they offer, so each kind of outlet gets a simple
 * screen for the way it works. Pure; tested in outlet-model.test.ts.
 *
 * Kept in restaurants.branding.model. Older values: "fine_dine" reads as Restaurant, "hotel" as
 * Hotel + Restaurant.
 */

export type OutletModel =
  | "restaurant" | "cafe" | "cloud_kitchen" | "bar"
  | "hotel_restaurant" | "hotel_cafe" | "hostel_restaurant" | "hostel_cafe";

export interface ModelProfile {
  id: OutletModel;
  label: string;
  /** One line for the console. */
  about: string;
  /** What POS Billdesk's first screen leads with: the floor, or a new counter bill. */
  startsOn: "tables" | "counter";
  /** Dine-in tables are offered. Cloud kitchens have none. */
  dineIn: boolean;
  /** The counter bill a café or cloud kitchen leads with. */
  counterType: "takeaway" | "delivery";
  /** In-house guests order from their room and the bill goes on the room. */
  rooms: boolean;
  /** What a room is called to staff. */
  roomWord: "Room" | "Room or bed";
  /** Liquor can be priced under state VAT instead of GST. */
  liquorVat: boolean;
}

const BASE = { startsOn: "tables", dineIn: true, counterType: "takeaway", rooms: false, roomWord: "Room", liquorVat: false } as const;

export const OUTLET_MODELS: ModelProfile[] = [
  { ...BASE, id: "restaurant", label: "Restaurant", about: "Tables first: dine-in, takeaway and delivery." },
  { ...BASE, id: "cafe", label: "Café", about: "Opens on a quick counter bill, takeaway first; tables optional.", startsOn: "counter" },
  { ...BASE, id: "cloud_kitchen", label: "Cloud kitchen", about: "No tables or dine-in: takeaway and delivery only.", startsOn: "counter", dineIn: false },
  { ...BASE, id: "bar", label: "Bar / Pub", about: "Tables and running tabs; liquor billed under state VAT, food under GST.", liquorVat: true },
  { ...BASE, id: "hotel_restaurant", label: "Hotel + Restaurant", about: "Restaurant with room ordering and room bills for in-house guests.", rooms: true },
  { ...BASE, id: "hotel_cafe", label: "Hotel + Café", about: "Café counter with room ordering and room bills for in-house guests.", startsOn: "counter", rooms: true },
  { ...BASE, id: "hostel_restaurant", label: "Hostel + Restaurant", about: "Restaurant with room and bed ordering and room bills for in-house guests.", rooms: true, roomWord: "Room or bed" },
  { ...BASE, id: "hostel_cafe", label: "Hostel + Café", about: "Café counter with room and bed ordering and room bills for in-house guests.", startsOn: "counter", rooms: true, roomWord: "Room or bed" },
];

const LEGACY: Record<string, OutletModel> = { fine_dine: "restaurant", hotel: "hotel_restaurant" };

export const isOutletModel = (v: unknown): v is OutletModel => typeof v === "string" && OUTLET_MODELS.some((m) => m.id === v);

/** The model an outlet runs; anything unknown or missing is a Restaurant. */
export function normaliseModel(v: unknown): OutletModel {
  if (isOutletModel(v)) return v;
  if (typeof v === "string" && Object.prototype.hasOwnProperty.call(LEGACY, v)) return LEGACY[v]!;
  return "restaurant";
}

export function modelProfile(v: unknown): ModelProfile {
  const id = normaliseModel(v);
  return OUTLET_MODELS.find((m) => m.id === id)!;
}

/** The model as stored in branding: an outlet's chosen model, or null for an unknown value (refused). */
export function storedModel(v: unknown): OutletModel | null {
  return isOutletModel(v) ? v : null;
}
