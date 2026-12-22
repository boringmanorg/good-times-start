/**
 * Everything waiting on the admin, in one list for the POS Manager bell. Pure, tested.
 * Each item has a stable id, so a new one can chime and raise a phone / desktop notification once.
 */

export type AlertAction = { to: "/settings"; hash: "terminals" | "plan" } | { to: "/stock" } | { event: "pos:qr-requests" | "pos:bookings" | "pos:held-bills" | "pos:missing-bills" };

export interface AdminAlert {
  id: string;
  title: string;
  detail: string;
  /** Needs doing now (shown first, in amber). */
  urgent: boolean;
  action: AlertAction;
  label: string;
}

export interface AlertInput {
  pendingTerminals: { device_id: string; app: string; login_email: string }[];
  /** Logins asking for a device another login is using. */
  terminalRequests?: { device_id: string; name: string; claim_email: string }[];
  waitingForSeat: number;
  pendingPurchases: { id: string; returns: boolean; amount: number }[];
  qrOrders: number;
  bookingRequests: number;
  /** Bills counters couldn't upload (the cloud refused them for that login), waiting for an admin. */
  heldBills?: number;
  /** Bills the kitchen has tickets for but the cloud has no bill (missing-bills.ts). */
  missingBills?: number;
  /** Terminals that last reported bills or kitchen tickets the cloud hasn't accepted (report_terminal_sync). */
  unsentTerminals?: { device_id: string; name: string; count: number; since: number; reportedAt: number }[];
  plan: { name: string; dueDate: number | null; lapsed: boolean; paused: boolean } | null;
  now?: number;
}

const APP_NAME: Record<string, string> = { pos: "POS Billdesk", manager: "POS Manager", waiter: "Waiter Pro" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const UNSENT_ALERT_MS = 10 * 60_000;
/** A terminal reports at least every 5 minutes while it syncs: 15 minutes of silence means offline or closed. */
export const TERMINAL_QUIET_MS = 15 * 60_000;
function waited(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h${min % 60 ? ` ${min % 60} min` : ""}` : `${Math.floor(h / 24)} days`;
}
function clock(at: number): string {
  return new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function adminAlerts(i: AlertInput): AdminAlert[] {
  const now = i.now ?? Date.now();
  const out: AdminAlert[] = [];
  for (const t of i.pendingTerminals) {
    out.push({ id: `terminal:${t.device_id}`, urgent: true, title: `New ${APP_NAME[t.app] ?? "terminal"} wants to join`,
      detail: `${t.login_email || "A login"} signed in on a new device. Approve and name it, or turn it away.`, action: { to: "/settings", hash: "terminals" }, label: "Review" });
  }
  for (const t of i.terminalRequests ?? []) {
    out.push({ id: `terminal-request:${t.device_id}:${t.claim_email}`, urgent: true, title: `Another login wants ${t.name || "a terminal"}`,
      detail: `${t.claim_email || "A login"} signed in on a device another login is using. It keeps working for its current login until you decide.`, action: { to: "/settings", hash: "terminals" }, label: "Review" });
  }
  if (i.pendingPurchases.length) {
    const returns = i.pendingPurchases.filter((p) => p.returns).length;
    const total = i.pendingPurchases.reduce((s, p) => s + Math.abs(p.amount), 0);
    out.push({ id: `purchases:${i.pendingPurchases.map((p) => p.id).sort().join(",")}`, urgent: true,
      title: `${plural(i.pendingPurchases.length, "purchase")} to approve`,
      detail: `${returns ? `${plural(returns, "supplier return")} included · ` : ""}₹${Math.round(total).toLocaleString("en-IN")} in all. Check the supplier bills.`, action: { to: "/stock" }, label: "Open Purchase" });
  }
  if (i.heldBills) out.push({ id: `held:${i.heldBills}`, urgent: true, title: `${plural(i.heldBills, "bill")} held back on a counter`,
    detail: "The cloud refused it for the counter's login. This admin terminal takes it in automatically; if that keeps failing, accept it here.", action: { event: "pos:held-bills" }, label: "Review" });
  if (i.missingBills) out.push({ id: `missing:${i.missingBills}`, urgent: true, title: `${plural(i.missingBills, "bill")} missing from the cloud`,
    detail: "The kitchen got tickets for these bills, but the bill itself never reached the cloud. It is still on the counter that made it.", action: { event: "pos:missing-bills" }, label: "See which" });
  for (const t of i.unsentTerminals ?? []) {
    // A bill normally goes up within seconds: only a wait of 10 minutes or more is worth the bell.
    if (t.count <= 0 || now - t.since < UNSENT_ALERT_MS) continue;
    const quiet = now - t.reportedAt >= TERMINAL_QUIET_MS;
    out.push({ id: `unsent:${t.device_id}:${t.count}`, urgent: true,
      title: `${t.name}: ${plural(t.count, "bill")} not in the cloud for ${waited(now - t.since)}`,
      detail: quiet
        ? `It hasn't been online since ${clock(t.reportedAt)}. Open it and connect it to the internet: the bills are safe on it until then.`
        : "It keeps trying. Open Sync on that terminal to see why, or press Sync now there.",
      action: { to: "/settings", hash: "terminals" }, label: "Terminals" });
  }
  if (i.qrOrders > 0) out.push({ id: `qr:${i.qrOrders}`, urgent: true, title: `${plural(i.qrOrders, "QR order")} waiting`, detail: "Guests are waiting for the counter to accept.", action: { event: "pos:qr-requests" }, label: "Open" });
  if (i.bookingRequests > 0) out.push({ id: `bookings:${i.bookingRequests}`, urgent: true, title: `${plural(i.bookingRequests, "table booking request")}`, detail: "Allot a table and confirm, or decline.", action: { event: "pos:bookings" }, label: "Open" });
  if (i.waitingForSeat > 0) out.push({ id: `seats:${i.waitingForSeat}`, urgent: false, title: `${plural(i.waitingForSeat, "device")} waiting for a free place`, detail: "The plan's places for that app are full. Release an old device, or ask XTSY to upgrade.", action: { to: "/settings", hash: "terminals" }, label: "Terminals" });
  if (i.plan) {
    const days = i.plan.dueDate === null ? null : Math.ceil((i.plan.dueDate - now) / 86_400_000);
    if (i.plan.paused) out.push({ id: "plan:paused", urgent: true, title: `${i.plan.name} plan is paused`, detail: "Billing keeps working. Contact XTSY to resume the extras.", action: { to: "/settings", hash: "plan" }, label: "Plan" });
    else if (i.plan.lapsed) out.push({ id: "plan:lapsed", urgent: true, title: `${i.plan.name} renewal overdue`, detail: "Billing keeps working; plan extras are switched off until renewal.", action: { to: "/settings", hash: "plan" }, label: "Plan" });
    else if (days !== null && days <= 5) out.push({ id: `plan:due:${days}`, urgent: days <= 0, title: days <= 0 ? `${i.plan.name} renewal due today` : `${i.plan.name} renews in ${plural(days, "day")}`, detail: "Pay XTSY to keep every feature on.", action: { to: "/settings", hash: "plan" }, label: "Plan" });
  }
  return out.sort((a, b) => Number(b.urgent) - Number(a.urgent));
}
