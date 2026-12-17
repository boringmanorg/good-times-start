import { lazy, Suspense, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { REMOTE_SYNC_EVENT } from "@/lib/terminal-signal";
import { useStaff } from "@/lib/staff";
import { prepareOfflineNumbers } from "@/lib/restaurant-numbering";
import { allowAppWorker } from "@/lib/app-install-logic";

const BookingAlerts = lazy(() => import("./BookingAlerts").then((m) => ({ default: m.BookingAlerts })));
const PurchaseAlerts = lazy(() => import("@/components/PurchaseAlerts").then((m) => ({ default: m.PurchaseAlerts })));

/**
 * Runs once at the app root (not per page) so the realtime channel and sync
 * timers survive navigation between Billing, Tables, Kitchen and the rest.
 */
export function LiveSync() {
  const user = useStaff().user;
  const restaurantId = user?.restaurantId ?? null;
  const preparesNumbers = (user?.role === "owner" || user?.role === "manager" || user?.role === "cashier" || user?.role === "captain");
  useEffect(() => {
    if (!restaurantId) return;
    // Ask the browser never to clear this device's saved bills/KOTs when storage runs low.
    void navigator.storage?.persist?.().catch(() => false);
    let stopped = false;
    let loading = false;
    let stop: (() => void) | undefined;
    const start = () => {
      if (stopped || stop || loading) return;
      loading = true;
      void import("@/lib/cloud-sync")
        .then((m) => {
          if (!stopped) stop = m.startLiveSync(restaurantId);
        })
        .catch(() => {
          // A cold offline reopen may not have this new chunk cached yet. Local billing
          // and its outbox still work; the online event retries the sync engine.
        })
        .finally(() => { loading = false; });
    };
    start();
    window.addEventListener("online", start);
    return () => {
      stopped = true;
      stop?.();
      window.removeEventListener("online", start);
    };
  }, [restaurantId]);
  const queryClient = useQueryClient();
  // Sync now on another terminal also refreshes Bookings and QR requests here (they live outside the record sync).
  useEffect(() => {
    if (!restaurantId) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["guest-orders", restaurantId] });
      void queryClient.invalidateQueries({ queryKey: ["guest-order-history", restaurantId] });
    };
    window.addEventListener(REMOTE_SYNC_EVENT, refresh);
    return () => window.removeEventListener(REMOTE_SYNC_EVENT, refresh);
  }, [restaurantId, queryClient]);
  useEffect(() => {
    if (!restaurantId || !preparesNumbers) return;
    // The Lovable editor and preview are not counters: holding spare numbers there only leaves gaps.
    if (!allowAppWorker(true, window.location.hostname, window.self !== window.top, "")) return;
    const refill = () => { void prepareOfflineNumbers().catch(() => { /* Existing reserves remain usable offline. */ }); };
    refill();
    window.addEventListener("online", refill);
    const timer = window.setInterval(refill, 60_000);
    return () => { window.removeEventListener("online", refill); window.clearInterval(timer); };
  }, [restaurantId, preparesNumbers]);
  return <Suspense fallback={null}><BookingAlerts /><PurchaseAlerts /></Suspense>;
}
