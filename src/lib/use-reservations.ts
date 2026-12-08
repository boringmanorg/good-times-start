import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { supabase } from "@/lib/supabase-app";
import { getDb } from "./db";
import { useStaff } from "./staff";
import type { Reservation } from "./reservations";
import { applyBookingCancellations, flushBookingCancellations, queueBillBookingCancellation } from "./booking-cancellation";

// 20 s, in step with live sync: at 3 s this one read was most of the database traffic and data transfer.
const POLL_MS = 20_000;
type FeedState = { connected: boolean; error: string };
type Feed = { state: FeedState; listeners: Set<(state: FeedState) => void>; refresh: () => void; stop: () => void };

/**
 * One bookings reader per restaurant per window. Several parts of a screen use bookings at once
 * (alerts, floor, Orders, the Bookings dialog); each used to run its own 3-second timer, which made
 * this the database's busiest request. They now share one timer and one saved copy.
 */
const feeds = new Map<string, Feed>();

function startFeed(restaurant: string, key: string): Feed {
  let alive = true;
  let running = false;
  const listeners = new Set<(state: FeedState) => void>();
  const feed: Feed = { state: { connected: false, error: "" }, listeners, refresh: () => void refresh(), stop };
  const set = (next: Partial<FeedState>) => {
    feed.state = { ...feed.state, ...next };
    for (const listener of listeners) listener(feed.state);
  };
  async function refresh() {
    if (running || !navigator.onLine) { if (alive && !navigator.onLine) set({ connected: false }); return; }
    running = true;
    try {
      const voids = await getDb().orders.where("status").equals("void").toArray();
      for (const order of voids.filter((o) => o.reservationId)) await queueBillBookingCancellation(restaurant, order);
      let cleanupError = "";
      try { await flushBookingCancellations(restaurant); } catch (e) { cleanupError = e instanceof Error ? e.message : "Booking cleanup pending."; }
      const result = await supabase.from("guest_reservations").select("*").eq("restaurant_id", restaurant).order("arrival_at").limit(1000);
      if (result.error) throw result.error;
      if (!alive) return;
      await getDb().meta.put({ key, value: JSON.stringify({ rows: result.data, at: Date.now() }) });
      set({ connected: true, error: cleanupError });
    } catch { if (alive) set({ connected: false, error: "Bookings unavailable — showing saved arrivals." }); }
    finally { running = false; }
  }
  const online = () => void refresh();
  const offline = () => set({ connected: false });
  const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, POLL_MS);
  window.addEventListener("online", online); window.addEventListener("offline", offline);
  function stop() { alive = false; window.clearInterval(timer); window.removeEventListener("online", online); window.removeEventListener("offline", offline); }
  return feed;
}

function joinFeed(restaurant: string, key: string, listener: (state: FeedState) => void): () => void {
  const feed = feeds.get(restaurant) ?? startFeed(restaurant, key);
  feeds.set(restaurant, feed);
  feed.listeners.add(listener);
  listener(feed.state);
  feed.refresh();
  return () => {
    feed.listeners.delete(listener);
    if (feed.listeners.size > 0) return;
    feed.stop();
    if (feeds.get(restaurant) === feed) feeds.delete(restaurant);
  };
}

export function useReservations() {
  const { user } = useStaff();
  const restaurant = user?.restaurantId;
  const key = `reservations:${restaurant ?? "none"}`;
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const cache = useLiveQuery(async () => {
    const row = await getDb().meta.get(key);
    if (!row || typeof row.value !== "string") return { rows: [] as Reservation[], at: 0 };
    try { const cached = JSON.parse(row.value) as { rows: Reservation[]; at: number }; return { ...cached, rows: restaurant ? await applyBookingCancellations(restaurant, cached.rows) : [] }; } catch { return { rows: [] as Reservation[], at: 0 }; }
  }, [key], { rows: [] as Reservation[], at: 0 });
  useEffect(() => {
    if (!restaurant) return;
    return joinFeed(restaurant, key, (state) => { setConnected(state.connected); setError(state.error); });
  }, [restaurant, key]);
  const update = async (id: string, status: "confirmed" | "arrived" | "cancelled" | "rejected") => {
    if (!navigator.onLine) throw new Error("Reconnect before confirming or cancelling a booking.");
    const result = await supabase.rpc("manage_guest_reservation", { _id: id, _status: status });
    if (result.error) throw new Error(result.error.message);
    // Never claim a status change until the server's authoritative row is read back.
    const readback = await supabase.from("guest_reservations").select("*").eq("restaurant_id", restaurant ?? "").order("arrival_at").limit(1000);
    if (readback.error) throw new Error("Saved, but couldn't refresh bookings. Reconnect to check the status.");
    await getDb().meta.put({ key, value: JSON.stringify({ rows: readback.data, at: Date.now() }) });
  };
  /** Give a booking its table and confirm it in one step (the guest never chose one). */
  const allot = async (id: string, table: string) => {
    if (!navigator.onLine) throw new Error("Reconnect before allotting a table.");
    const result = await supabase.rpc("allot_guest_reservation" as never, { _id: id, _table: table } as never) as unknown as { error: { message: string } | null };
    if (result.error) throw new Error(result.error.message);
    const readback = await supabase.from("guest_reservations").select("*").eq("restaurant_id", restaurant ?? "").order("arrival_at").limit(1000);
    if (readback.error) throw new Error("Saved, but couldn't refresh bookings. Reconnect to check the status.");
    await getDb().meta.put({ key, value: JSON.stringify({ rows: readback.data, at: Date.now() }) });
  };
  return { rows: restaurant ? cache.rows : [], at: cache.at, connected, error, update, allot };
}