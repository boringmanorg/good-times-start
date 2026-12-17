import { supabase } from "@/lib/supabase-app";
import type { Kot, Material, MenuItem, Order, StockEntry } from "./types";

/** Records released by the cloud only for a fresh admin approval belonging to this login. */
export interface ProtectedRecords {
  orders: Order[];
  kots: Kot[];
  stock: StockEntry[];
  menu: MenuItem[];
  materials: Material[];
}

function rows<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

/** Treat a malformed answer as empty rather than rendering partially trusted data. */
export function parseProtectedRecords(value: unknown): ProtectedRecords {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    orders: rows<Order>(data["orders"]),
    kots: rows<Kot>(data["kots"]),
    stock: rows<StockEntry>(data["stock"]),
    menu: rows<MenuItem>(data["menu"]),
    materials: rows<Material>(data["materials"]),
  };
}

export async function loadProtectedRecords(approval: string, from: number, to: number): Promise<ProtectedRecords> {
  const client = supabase as unknown as { rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
  const { data, error } = await client.rpc("approved_staff_records", { _approval: approval, _from_ms: Math.floor(from), _to_ms: Math.floor(to) });
  if (error) throw new Error(error.message);
  return parseProtectedRecords(data);
}
