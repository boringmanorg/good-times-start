import { toast } from "sonner";
import { ROLE_LABELS } from "./staff";
import { can, currentAdminCodeKey, needsPin, type Action } from "./permissions";

/*
 * One admin-code prompt for the whole app. allow() is called before any action the
 * admin can switch per role: it says no (Off), goes ahead (On), or asks for
 * the admin's current 60-second code on this device (On with admin code).
 */

/** verify: check the code somewhere else (the cloud) instead of on this device. */
type Request = { label: string; resolve: (ok: boolean) => void; verify?: ((code: string) => Promise<boolean>) | undefined };
let pending: Request | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const l of listeners) l(); };

export function subscribePin(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function currentPinRequest(): Request | null { return pending; }

export function askPin(label: string, verify?: (code: string) => Promise<boolean>): Promise<boolean> {
  pending?.resolve(false);
  return new Promise((resolve) => {
    pending = { label, verify, resolve: (ok) => { pending = null; emit(); resolve(ok); } };
    emit();
  });
}

type Who = { role: string } | null | undefined;

export async function allow(user: Who, action: Action, label: string): Promise<boolean> {
  const role = user?.role as keyof typeof ROLE_LABELS | undefined;
  if (!can(user as never, action)) {
    toast.error(`${role && ROLE_LABELS[role] ? ROLE_LABELS[role] : "This login"} can't do this: ${label.toLowerCase()}. Ask the admin.`);
    return false;
  }
  if (!needsPin(user as never, action)) return true;
  if (!currentAdminCodeKey()) {
    toast.error("This needs the admin code, but it isn't set up yet. The admin can set it up in Settings → Roles.");
    return false;
  }
  return askPin(label);
}

/* Settling with the admin code is checked by the cloud (a code typed on this device alone can't
   settle), so it needs the internet. The approval travels on the settled bill as settleApproval. */
const APPROVAL_TTL_MS = 14 * 60_000;
let settleApproval: { id: string; at: number } | null = null;
export function currentSettleApproval(now = Date.now()): string | undefined {
  return settleApproval && now - settleApproval.at < APPROVAL_TTL_MS ? settleApproval.id : undefined;
}
export function clearSettleApproval() { settleApproval = null; }

export async function allowSettle(user: Who, label: string, restaurantId: string | null | undefined): Promise<boolean> {
  if (!needsPin(user as never, "bill.settle")) return allow(user, "bill.settle", label);
  if (!can(user as never, "bill.settle")) return allow(user, "bill.settle", label);
  if (!restaurantId) { toast.error("Sign in to the restaurant to settle with the admin code."); return false; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    toast.error("Settling needs the admin code, which is checked online. Connect to the internet, or ask the owner or a manager to settle.");
    return false;
  }
  const { supabase } = await import("./supabase-app");
  clearSettleApproval();
  return askPin(label, async (code) => {
    const { data, error } = await supabase.rpc("approve_settlement", { _restaurant: restaurantId, _code: code });
    if (error) throw new Error(error.message);
    if (typeof data !== "string" || !data) return false;
    settleApproval = { id: data, at: Date.now() };
    return true;
  });
}

/* Protected screens (dashboard, summary, settings): while online the cloud checks the admin code,
   so a changed screen on one device can't skip it. Offline, or if the cloud can't be reached,
   the device checks it as before, so counters keep their recent bills during an outage. */
export async function allowScreen(user: Who, action: Action, label: string, restaurantId: string | null | undefined): Promise<boolean> {
  if (!can(user as never, action) || !needsPin(user as never, action)) return allow(user, action, label);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!restaurantId || offline) return allow(user, action, label);
  const { supabase } = await import("./supabase-app");
  const { checkAdminCode, lastUsedStep, markStepUsed } = await import("./admin-code");
  return askPin(label, async (code) => {
    const { data, error } = await supabase.rpc("verify_admin_code", { _restaurant: restaurantId, _code: code });
    if (!error) return data === true;
    if (error.code === "42501") return false;
    const step = await checkAdminCode(code, currentAdminCodeKey(), Date.now(), lastUsedStep());
    if (step === null) return false;
    markStepUsed(step);
    return true;
  });
}
