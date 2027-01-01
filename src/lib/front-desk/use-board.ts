import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase-app";
import { parseBoard, type Board } from "./board";
import { NO_LIVE, type FreeCounts, type Live, type LiveBooking } from "./live";

interface Answer {
  data: Record<string, unknown>[] | null;
  error: { message: string; code?: string } | null;
}
interface Rows extends PromiseLike<Answer> {
  select: (c: string) => Rows;
  eq: (c: string, v: string) => Rows;
  order: (c: string, o: { ascending: boolean }) => Rows;
  limit: (n: number) => Rows;
}
const table = (name: string) => supabase.from(name as never) as unknown as Rows;

/** The live tables may not be there yet (before the sync is switched on): then there is no live layer. */
async function live(restaurantId: string): Promise<Live> {
  const [bookings, free, sync] = await Promise.all([
    table("front_desk_bookings").select("*").eq("restaurant_id", restaurantId).limit(1000),
    table("front_desk_free").select("free, base").eq("restaurant_id", restaurantId),
    table("front_desk_sync").select("checked_at, error").eq("restaurant_id", restaurantId),
  ]);
  const failed = bookings.error ?? free.error ?? sync.error;
  if (failed) {
    if (failed.code === "PGRST205" || failed.code === "42P01") return NO_LIVE;
    throw new Error(failed.message);
  }
  return {
    bookings: (bookings.data ?? []).map((r): LiveBooking => ({
      id: Number(r["booking_id"]),
      guest: String(r["guest"]),
      via: String(r["via"]),
      arrives: String(r["arrives"]),
      leaves: String(r["leaves"]),
      rooms: r["rooms"] as LiveBooking["rooms"],
      state: r["state"] as LiveBooking["state"],
      balance: r["balance"] === null ? null : Number(r["balance"]),
      total: r["total"] === null ? null : Number(r["total"]),
      bookedAt: String(r["booked_at"]),
      changedAt: String(r["changed_at"]),
    })),
    free: (free.data?.[0]?.["free"] as FreeCounts | undefined) ?? null,
    base: (free.data?.[0]?.["base"] as FreeCounts | null | undefined) ?? null,
    checkedAt: (sync.data?.[0]?.["checked_at"] as string | null | undefined) ?? null,
    error: (sync.data?.[0]?.["error"] as string | null | undefined) ?? null,
  };
}

/** The newest full board (owner, manager and Reception only) and everything live since, or null. */
export function useFrontDeskBoard(restaurantId: string | null | undefined) {
  const client = useQueryClient();
  // A booking or a free count changed in the cloud: read again at once.
  useEffect(() => {
    if (!restaurantId) return;
    let timer: number | undefined;
    const changed = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => void client.invalidateQueries({ queryKey: ["front-desk", restaurantId] }),
        150,
      );
    };
    const channel = supabase.channel(`front-desk-${restaurantId}-${Date.now()}`);
    for (const name of ["front_desk_bookings", "front_desk_free"])
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: name, filter: `restaurant_id=eq.${restaurantId}` },
        changed,
      );
    channel.subscribe((status: string) => {
      if (status === "SUBSCRIBED") changed(); // anything missed while the line was down
    });
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [restaurantId, client]);
  return useQuery({
    queryKey: ["front-desk", restaurantId],
    enabled: !!restaurantId,
    staleTime: 30_000,
    // Realtime carries the news; this only covers a dropped line.
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<{ board: Board; live: Live } | null> => {
      const [{ data, error }, now] = await Promise.all([
        table("front_desk_boards")
          .select("payload")
          .eq("restaurant_id", restaurantId!)
          .order("day", { ascending: false })
          .limit(1),
        live(restaurantId!),
      ]);
      if (error) throw new Error(error.message);
      const board = parseBoard(data?.[0]?.["payload"]);
      return board ? { board, live: now } : null;
    },
  });
}
