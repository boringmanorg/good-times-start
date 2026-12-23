import { toast } from "sonner";
import { ROLE_LABELS } from "./staff";
import { can, needsPin, type Action } from "./permissions";

/*
 * One admin-code prompt for the whole app. allow() is called before any action the
 * admin can switch per role: it says no (Off), goes ahead (On), or asks for
 * the admin's current 30-second code, checked online (On with admin code).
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
const APPROVAL_TTL_MS = 14 * 60_000;

/* The admin code is always checked in the cloud: staff devices never hold its secret. */
let pinRestaurant: string | null = null;
export function setPinRestaurant(id: string | null | undefined) { pinRestaurant = id ?? null; }

/* Printing a running bill with the admin code: the cloud's approval travels on the bill as
   printApproval, and the cloud refuses the bill's new number without it. */
let printApproval: { id: string; at: number } | null = null;
export function currentPrintApproval(now = Date.now()): string | undefined {
  return printApproval && now - printApproval.at < APPROVAL_TTL_MS ? printApproval.id : undefined;
}
export function clearPrintApproval() { printApproval = null; }

export async function allow(user: Who, action: Action, label: string): Promise<boolean> {
  const role = user?.role as keyof typeof ROLE_LABELS | undefined;
  if (!can(user as never, action)) {
    toast.error(`${role && ROLE_LABELS[role] ? ROLE_LABELS[role] : "This login"} can't do this: ${label.toLowerCase()}. Ask the admin.`);
    return false;
  }
  if (!needsPin(user as never, action)) return true;
  const restaurantId = pinRestaurant;
  if (!restaurantId) { toast.error("Sign in to the restaurant to use the admin code."); return false; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    toast.error("This needs the admin code, which is checked online. Connect to the internet, or ask the owner or a manager.");
    return false;
  }
  const { supabase } = await import("./supabase-app");
  if (action === "bill.print") clearPrintApproval();
  const purpose = approvalPurposeOf(action);
  return askPin(label, async (code) => {
    if (purpose) {
      const { data, error } = await supabase.rpc("approve_admin_action" as never, { _restaurant: restaurantId, _code: code, _purpose: purpose } as never);
      if (error) throw new Error((error as { message: string }).message);
      if (typeof data !== "string" || !data) return false;
      actionApprovals[purpose] = { id: data, at: Date.now() };
      return true;
    }
    if (action === "bill.print") {
      const { data, error } = await supabase.rpc("approve_bill_print", { _restaurant: restaurantId, _code: code });
      if (error) throw new Error(error.message);
      if (typeof data !== "string" || !data) return false;
      printApproval = { id: data, at: Date.now() };
      return true;
    }
    const { data, error } = await supabase.rpc("verify_admin_code", { _restaurant: restaurantId, _code: code });
    if (error) throw new Error(error.message);
    return data === true;
  });
}

/* Discounts and cancelling items the kitchen already has, "On with admin code": the cloud's
   approval travels on the bill (discountApproval / kotEditApproval), and the cloud refuses a
   cashier's or captain's discount change or kitchen cancellation without it. */
type ApprovalPurpose = "discount" | "kot_edit" | "points" | "dashboard" | "costing" | "reports";
const actionApprovals: Partial<Record<ApprovalPurpose, { id: string; at: number }>> = {};
function approvalPurposeOf(action: Action): ApprovalPurpose | null {
  if (action === "bill.discount" || action === "bill.nc") return "discount";
  if (action === "kot.edit") return "kot_edit";
  if (action === "dashboard.view") return "dashboard";
  if (action === "costing.view") return "costing";
  if (action === "reports.summary") return "reports";
  return null;
}

/** A protected screen sends this id to the cloud; the cloud checks user, purpose and age again. */
export function currentScreenApproval(action: Action, now = Date.now()): string | undefined {
  const purpose = approvalPurposeOf(action);
  if (purpose !== "dashboard" && purpose !== "costing" && purpose !== "reports") return undefined;
  const approval = actionApprovals[purpose];
  return approval && now - approval.at < APPROVAL_TTL_MS ? approval.id : undefined;
}
/** Re-lock the visible gate when the cloud stops accepting this screen's approval. */
export function screenApprovalExpiresAt(action: Action): number | undefined {
  const purpose = approvalPurposeOf(action);
  if (purpose !== "dashboard" && purpose !== "costing" && purpose !== "reports") return undefined;
  const approval = actionApprovals[purpose];
  return approval ? approval.at + APPROVAL_TTL_MS : undefined;
}
/** The fresh approvals to stamp on a bill being saved (none when nothing was approved lately). */
export function approvalStamp(now = Date.now()): { discountApproval?: string; kotEditApproval?: string; pointsApproval?: string } {
  const fresh = (a: { id: string; at: number } | undefined) => (a && now - a.at < APPROVAL_TTL_MS ? a.id : undefined);
  const discount = fresh(actionApprovals.discount);
  const kotEdit = fresh(actionApprovals.kot_edit);
  const points = fresh(actionApprovals.points);
  return { ...(discount ? { discountApproval: discount } : {}), ...(kotEdit ? { kotEditApproval: kotEdit } : {}), ...(points ? { pointsApproval: points } : {}) };
}

/* Paying with loyalty points: a cashier's or waiter's bill always needs the owner's or a manager's
   code, checked online and good for that one bill (pointsApproval). The cloud refuses the bill
   without it, whatever Settings → Roles says. Owners and managers need no code. */
export async function allowPointsPayment(user: Who, restaurantId: string | null | undefined): Promise<boolean> {
  if (user?.role === "owner" || user?.role === "manager") return true;
  delete actionApprovals.points;
  if (!restaurantId) { toast.error("Sign in to the restaurant to take loyalty points."); return false; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    toast.error("Paying with loyalty points needs the admin code, which is checked online. Connect to the internet, or take another payment.");
    return false;
  }
  const { supabase } = await import("./supabase-app");
  return askPin("Pay with loyalty points", async (code) => {
    const { data, error } = await supabase.rpc("approve_admin_action" as never, { _restaurant: restaurantId, _code: code, _purpose: "points" } as never);
    if (error) throw new Error((error as { message: string }).message);
    if (typeof data !== "string" || !data) return false;
    actionApprovals.points = { id: data, at: Date.now() };
    return true;
  });
}
/** One approval pays one bill: forget it once the bill is saved (or the payment was dropped). */
export function clearPointsApproval() { delete actionApprovals.points; }

/**
 * A screenshot is only a payment claim. Owners/managers can confirm it directly; billing staff
 * need an online admin-code approval bound to that one guest order. Undefined means direct admin
 * confirmation, null means the person cancelled or is not allowed to ask.
 */
export async function guestPaymentApproval(user: Who, restaurantId: string | null | undefined): Promise<string | null | undefined> {
  if (user?.role === "owner" || user?.role === "manager") return undefined;
  if (user?.role !== "cashier" && user?.role !== "captain") {
    toast.error("Only the bill desk can check guest payments, with the admin code.");
    return null;
  }
  if (!restaurantId) { toast.error("Sign in to the restaurant to confirm a guest payment."); return null; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    toast.error("Confirming a screenshot needs the admin code, checked online. Reconnect or ask the owner or a manager.");
    return null;
  }
  const { supabase } = await import("./supabase-app");
  let approval: string | null = null;
  const ok = await askPin("Confirm this guest payment was received", async (code) => {
    const { data, error } = await supabase.rpc("approve_admin_action" as never, { _restaurant: restaurantId, _code: code, _purpose: "guest_payment" } as never);
    if (error) throw new Error((error as { message: string }).message);
    if (typeof data !== "string" || !data) return false;
    approval = data;
    return true;
  });
  return ok ? approval : null;
}

/* Settling with the admin code is checked by the cloud (a code typed on this device alone can't
   settle), so it needs the internet. The approval travels on the settled bill as settleApproval. */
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

/* Protected screens (dashboard, summary, settings): the cloud checks the admin code. */
export async function allowScreen(user: Who, action: Action, label: string, restaurantId: string | null | undefined): Promise<boolean> {
  if (restaurantId) setPinRestaurant(restaurantId);
  return allow(user, action, label);
}
