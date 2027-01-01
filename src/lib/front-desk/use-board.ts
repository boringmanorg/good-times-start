import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase-app";
import { addDays, DAYS_EACH_WAY, indiaToday, parseBoard, withPast } from "./board";
import { refreshSays, type Refreshed } from "./refresh";
import type { FreeCounts, Live, LiveBooking } from "./live";

type Raw = Record<string, unknown>;
async function read(restaurantId: string, from: string, to: string): Promise<Raw | null> {
  const { data, error } = await (
    supabase.rpc as unknown as (
      fn: string,
      args: Raw,
    ) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>
  ).call(supabase, "front_desk_read", { _restaurant: restaurantId, _from: from, _to: to });
  // Not set up in this cloud yet: the same as nothing read so far.
  if (error?.code === "PGRST202") return null;
  if (error) throw new Error(error.message);
  return data as Raw;
}
function liveOf(raw: Raw): Live {
  return {
    bookings: ((raw["bookings"] as Raw[] | null) ?? []).map((r): LiveBooking => ({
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
    free: (raw["free"] as FreeCounts | null) ?? null,
    base: (raw["base"] as FreeCounts | null) ?? null,
    checkedAt: (raw["checked_at"] as string | null) ?? null,
  };
}

/**
 * The hotel's stays from yesterday on, and the 90 days before them once `past` is asked for, so a day's
 * work at the desk doesn't download the history. Owner, managers and Reception only (the cloud decides).
 */
export function useFrontDeskBoard(restaurantId: string | null | undefined, past: boolean) {
  const client = useQueryClient();
  const today = indiaToday();
  // A booking, a free count or a whole new reading arrived in the cloud: read again at once.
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
    for (const name of ["front_desk_bookings", "front_desk_free", "front_desk_house"])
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

  const now = useQuery({
    queryKey: ["front-desk", restaurantId, today],
    enabled: !!restaurantId,
    staleTime: 30_000,
    // Realtime carries the news; this only covers a dropped line.
    refetchInterval: 3 * 60_000,
    refetchOnWindowFocus: true,
    queryFn: () => read(restaurantId!, addDays(today, -1), addDays(today, DAYS_EACH_WAY)),
  });
  const before = useQuery({
    queryKey: ["front-desk-past", restaurantId, today],
    enabled: !!restaurantId && past,
    staleTime: 60 * 60_000,
    queryFn: () => read(restaurantId!, addDays(today, -DAYS_EACH_WAY), addDays(today, -2)),
  });
  const board = useMemo(() => {
    const b = parseBoard(now.data, today);
    return b ? withPast(b, parseBoard(before.data, today)) : null;
  }, [now.data, before.data, today]);
  const live = useMemo(() => liveOf(now.data ?? {}), [now.data]);

  // Refresh asks ZimmerStack itself. The direct part is there with the answer; the full reading takes
  // about a minute, and `waiting` keeps the time of the one on screen until a newer one lands.
  const [asking, setAsking] = useState(false);
  const [waiting, setWaiting] = useState<string | null>(null);
  const made = board?.made ?? "";
  const { refetch } = now;
  const sync = useCallback(
    async (quiet = false) => {
      if (!restaurantId) return;
      setAsking(true);
      try {
        const { data, error } = await supabase.functions.invoke<Refreshed>("front-desk-sync", {
          body: { restaurant: restaurantId },
        });
        const fresh = parseBoard((await refetch()).data, today)?.made ?? made;
        const said = refreshSays(error ? null : data, fresh);
        if (data?.full === "started") setWaiting(fresh);
        if (!quiet || said.tone === "error") toast[said.tone](said.text);
      } finally {
        setAsking(false);
      }
    },
    [restaurantId, refetch, made, today],
  );
  useEffect(() => {
    if (waiting === null) return;
    if (made !== waiting) {
      setWaiting(null);
      toast.success("Front Desk is up to date with ZimmerStack.");
      return;
    }
    // The news comes by itself; asking again covers a dropped line.
    const look = window.setInterval(() => void refetch(), 10_000);
    const late = window.setTimeout(() => {
      setWaiting(null);
      toast.warning(
        "The full update is taking longer than usual. It shows here as soon as it lands.",
      );
    }, 4 * 60_000);
    return () => {
      window.clearInterval(look);
      window.clearTimeout(late);
    };
  }, [waiting, made, refetch]);
  return {
    board,
    live,
    opening: now.isPending,
    failed: now.isError,
    syncing: asking || waiting !== null,
    sync,
    pastOpening: past && before.isPending,
    pastFailed: past && before.isError,
    refetch: now.refetch,
  };
}
