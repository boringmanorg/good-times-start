import { useEffect, useState } from "react";

/**
 * Whether this device has a network connection. Waiter Pro works only online (owner, 11 Dec
 * 2026): orders, KOTs, bill requests and table moves go straight to the cloud so the counter
 * and kitchen see them at once. Only POS Billdesk keeps billing offline.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return online;
}

/** The message a waiter sees when an action needs the internet. */
export const WAITER_OFFLINE = "Waiter Pro needs the internet. Reconnect, or take this order at the counter: POS Billdesk keeps billing offline.";

/** Refuses a waiter action while offline; true when it may go ahead. */
export function waiterOnline(online = typeof navigator === "undefined" ? true : navigator.onLine): boolean {
  return online;
}
