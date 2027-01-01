import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { getDb } from "@/lib/db";
import { useModelProfile, useStaff } from "@/lib/staff";
import { supabase } from "@/lib/supabase-app";
import { parseRoomGuests, phoneToKeep, type RoomGuest, type Who } from "./room-guests";

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
const call: Rpc = (fn, args) => (supabase.rpc as unknown as Rpc).call(supabase, fn, args);
const saved = (rid: string) => `roomGuests:${rid}`;
const NONE: RoomGuest[] = [];

/** This device's last reading, for code outside a screen. */
export async function savedRoomGuests(): Promise<RoomGuest[]> {
  const row = await getDb().meta.where("key").startsWith("roomGuests:").first();
  return typeof row?.value === "string" ? parseRoomGuests(JSON.parse(row.value)) : [];
}

async function load(rid: string): Promise<RoomGuest[]> {
  const db = getDb();
  try {
    // A slow line must not hold up an order: after five seconds this device's last copy does.
    const late = new Promise<never>((_, no) =>
      window.setTimeout(() => no(new Error("slow")), 5000),
    );
    const { data, error } = await Promise.race([
      call("front_desk_rooms", { _restaurant: rid }),
      late,
    ]);
    if (error?.code === "PGRST202") return []; // not set up in this cloud yet
    if (error) throw new Error(error.message);
    const rows = parseRoomGuests(data);
    await db.meta.put({ key: saved(rid), value: JSON.stringify(rows) });
    return rows;
  } catch {
    const copy = (await db.meta.get(saved(rid)))?.value;
    return typeof copy === "string" ? parseRoomGuests(JSON.parse(copy)) : [];
  }
}

/** Who is in every room now, for outlets with rooms. Works offline from the last reading. */
export function useRoomGuests(): {
  guests: RoomGuest[];
  /** The rooms were really read: an empty answer before that says nothing about who left. */
  ready: boolean;
  keepPhone: (g: RoomGuest | null, who: Who) => void;
} {
  const { user } = useStaff();
  const { rooms } = useModelProfile();
  const client = useQueryClient();
  const rid = rooms ? user?.restaurantId : undefined;
  const q = useQuery({
    queryKey: ["room-guests", rid],
    enabled: !!rid,
    networkMode: "always",
    staleTime: 10_000,
    refetchInterval: 60_000,
    queryFn: () => load(rid!),
  });
  const keepPhone = useCallback(
    (g: RoomGuest | null, who: Who) => {
      const phone = phoneToKeep(g, who);
      if (!rid || !g || !phone) return;
      client.setQueryData<RoomGuest[]>(["room-guests", rid], (rows) =>
        rows?.map((r) => (r.booking === g.booking ? { ...r, phone } : r)),
      );
      // Best effort: the bill itself already carries the number.
      void call("front_desk_phone_save", {
        _restaurant: rid,
        _booking: g.booking,
        _phone: phone,
      }).then(undefined, () => undefined);
    },
    [rid, client],
  );
  return { guests: q.data ?? NONE, ready: !!q.data?.length, keepPhone };
}
