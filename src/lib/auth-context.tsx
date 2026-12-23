import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase-app";
import { loginForEmail, type LoginRow } from "./staff-login-logic";
import { AuthContext, type Membership, type SignedInStaff } from "./staff";
import { chosenOutlet, pickActive } from "./active-outlet";
import { clearAfterWithdrawal, membershipWithdrawn, readCachedStaff, readRememberedStaff, recheckDue, storedGrant, writeCachedStaff } from "./staff-cache";
import { getStaffGrant } from "./staff-grant.functions";
import type { StaffGrant } from "./staff-grant";
import { markStaffSignIn, signOutStaff, staffSignOutRequested, STAFF_SIGNED_OUT_EVENT } from "./staff-session";
import { preparePrivateCache, PrivateCacheError } from "./private-local-data";
import { toast } from "sonner";

/*
 * An approved device stays signed in and reopens offline with no time limit. Only an explicit
 * Sign out or an admin termination confirmed by the cloud forgets it; an expired connection
 * session, a failed refresh and a lost network never do. Saved bills remain on the device.
 */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return Promise.race([work, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

function productOfBranding(branding: unknown): string | undefined {
  const p = branding && typeof branding === "object" ? (branding as { product?: unknown }).product : undefined;
  return typeof p === "string" && p ? p : undefined;
}

function modelOfBranding(branding: unknown): string | undefined {
  const m = branding && typeof branding === "object" ? (branding as { model?: unknown }).model : undefined;
  return typeof m === "string" && m ? m.slice(0, 24) : undefined;
}

/** The cloud-signed roles to keep beside the remembered person; the last one when a new one can't be fetched. */
async function freshGrant(): Promise<StaffGrant | null> {
  try { return await withTimeout(getStaffGrant(), 8000); } catch { return storedGrant(); }
}

async function resolveStaff(id: string, email: string): Promise<SignedInStaff> {
  const [profile, members, loginQuery] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", id).maybeSingle(),
    supabase.from("restaurant_members").select("restaurant_id, role, restaurants(name, branding)").eq("user_id", id),
    (supabase as unknown as { from: (t: string) => any }).from("staff_logins").select("login, active, devices, whatsapp, display_name").eq("user_id", id).maybeSingle(), // eslint-disable-line @typescript-eslint/no-explicit-any
  ]);
  // Never mistake "couldn't reach the cloud" for "belongs to no restaurant".
  if (members.error) throw members.error;
  const memberships: Membership[] = (members.data ?? []).map((row) => {
    const product = productOfBranding(row.restaurants?.branding);
    const model = modelOfBranding(row.restaurants?.branding);
    return { restaurantId: row.restaurant_id, restaurantName: row.restaurants?.name ?? "Restaurant", role: row.role, ...(product ? { product } : {}), ...(model ? { model } : {}) };
  });
  // The outlet this device last chose, when the person still belongs to it; else the first.
  const active = pickActive(memberships, chosenOutlet());
  const loginRow = ((loginQuery as { data: LoginRow | null }).data ?? null);
  if (active) await preparePrivateCache(active.role);
  return {
    id,
    email,
    login: loginRow?.login ?? loginForEmail(email),
    loginRow,
    displayName: loginRow?.display_name || profile.data?.display_name || email.split("@")[0] || "Staff",
    role: active?.role ?? "unknown",
    restaurantId: active?.restaurantId ?? null,
    restaurantName: active?.restaurantName ?? "",
    ...(active?.product ? { product: active.product } : {}),
    ...(active?.model ? { model: active.model } : {}),
    memberships,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SignedInStaff | null>(null);
  const [loading, setLoading] = useState(true);
  // Whether the cloud has confirmed this sign-in since the app opened, and when it last did.
  const confirmed = useRef(false);
  const confirmedAt = useRef(0);
  // Same person, same access: keep the object, so a routine re-check redraws nothing.
  const keep = useCallback((next: SignedInStaff) => setUser((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next)), []);

  const load = useCallback(async () => {
    // The session is stored on the device: no network needed to know who's signed in.
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) {
      confirmed.current = false;
      // A connection session can expire by itself. Only a deliberate sign-out forgets the grant.
      const remembered = staffSignOutRequested() ? null : readRememberedStaff();
      if (!remembered && staffSignOutRequested()) writeCachedStaff(null);
      setUser(remembered);
      setLoading(false);
      return;
    }
    markStaffSignIn();
    const cached = readCachedStaff(session.user.id);
    // Approved devices open immediately, including offline; the membership re-check runs when online.
    if (cached) { keep(cached); setLoading(false); }
    try {
      const fresh = await withTimeout(resolveStaff(session.user.id, session.user.email ?? ""), 8000);
      if (staffSignOutRequested()) { setUser(null); setLoading(false); return; }
      // Admin termination is one of the only two ways this remembered sign-in can end.
      if (membershipWithdrawn(cached, fresh)) {
        await clearAfterWithdrawal();
        await signOutStaff();
        setUser(null);
        setLoading(false);
        return;
      }
      confirmed.current = true;
      confirmedAt.current = Date.now();
      keep(fresh);
      setLoading(false);
      const grant = await freshGrant();
      if (!staffSignOutRequested()) writeCachedStaff(fresh, grant);
    } catch (error) {
      if (error instanceof PrivateCacheError) {
        toast.error(error.message);
        await signOutStaff();
        setUser(null);
        setLoading(false);
        return;
      }
      // Offline, expired or slow: keep the remembered role. A failed check never signs out.
      if (!cached) setUser((u) => u ?? { id: session.user.id, email: session.user.email ?? "", displayName: session.user.email?.split("@")[0] ?? "Staff", role: "unknown", restaurantId: null, restaurantName: "", memberships: [], login: loginForEmail(session.user.email), loginRow: null });
    }
    setLoading(false);
  }, [keep]);

  // Ask the cloud again on reconnect and periodically while online so admin termination takes effect.
  useEffect(() => {
    const check = () => {
      if (recheckDue(confirmed.current, Date.now() - confirmedAt.current, typeof navigator === "undefined" || navigator.onLine !== false)) void load().catch(() => undefined);
    };
    const back = () => { void load().catch(() => undefined); };
    const signedOut = () => { confirmed.current = false; setUser(null); setLoading(false); };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener("online", back);
    window.addEventListener(STAFF_SIGNED_OUT_EVENT, signedOut);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", back);
      window.removeEventListener(STAFF_SIGNED_OUT_EVENT, signedOut);
    };
  }, [load]);

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!(["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"] as string[]).includes(event)) return;
      if (!session?.user) {
        const remembered = staffSignOutRequested() ? null : readRememberedStaff();
        if (!remembered && staffSignOutRequested()) writeCachedStaff(null);
        if (active) { setUser(remembered); setLoading(false); }
        return;
      }
      markStaffSignIn();
      // A fresh sign-in: show its remembered role at once, then confirm membership in the cloud.
      const cached = readCachedStaff(session.user.id);
      if (event === "SIGNED_IN" && active) { if (cached) setUser(cached); else setLoading(true); }
      void resolveStaff(session.user.id, session.user.email ?? "").then(async (resolved) => {
        if (staffSignOutRequested()) { if (active) setUser(null); return; }
        if (membershipWithdrawn(cached, resolved)) {
          await clearAfterWithdrawal();
          await signOutStaff();
          if (active) setUser(null);
          return;
        }
        confirmed.current = true;
        confirmedAt.current = Date.now();
        void freshGrant().then((grant) => { if (!staffSignOutRequested()) writeCachedStaff(resolved, grant); });
        if (active) setUser(resolved);
      }).catch(async (error) => {
        if (error instanceof PrivateCacheError) {
          toast.error(error.message);
          await signOutStaff();
          if (active) setUser(null);
          return;
        }
        // Offline: keep what we have, or a minimal signed-in person. Never turn this into sign-out.
        if (active && !cached) setUser((u) => u ?? { id: session.user.id, email: session.user.email ?? "", displayName: session.user.email?.split("@")[0] ?? "Staff", role: "unknown", restaurantId: null, restaurantName: "", memberships: [], login: loginForEmail(session.user.email), loginRow: null });
      }).finally(() => { if (active) setLoading(false); });
    });
    void load().catch(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [load]);

  return <AuthContext.Provider value={{ user, loading, refresh: load }}>{children}</AuthContext.Provider>;
}
