import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase-app";
import { loginForEmail, type LoginRow } from "./staff-login-logic";
import { AuthContext, type Membership, type SignedInStaff } from "./staff";
import { chosenOutlet, pickActive } from "./active-outlet";
import { clearAfterWithdrawal, membershipWithdrawn, opensWithoutCloud, readCachedStaff, recheckDue, storedGrant, writeCachedStaff } from "./staff-cache";
import { appFromLocation, appsFor } from "./staff-login-logic";
import { getChosenApp } from "./app-mode";
import { getStaffGrant } from "./staff-grant.functions";
import type { StaffGrant } from "./staff-grant";

/*
 * The signed-in person and their role are remembered on this device, so the
 * app opens instantly and keeps enforcing roles when the internet is down.
 * The cloud copy refreshes it whenever there's a connection (rules: staff-cache.ts).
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

/** Whether this window's app may open on the remembered sign-in before the cloud answers (POS Billdesk only). */
function offlineStartAllowed(cached: SignedInStaff): boolean {
  const app = appFromLocation(window.location.pathname, window.location.search) ?? getChosenApp() ?? appsFor(cached.login ?? null, cached.role)[0] ?? "pos";
  return opensWithoutCloud(app);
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
  // POS Manager or Waiter Pro opened with a remembered sign-in the cloud has not confirmed yet.
  const [needsInternet, setNeedsInternet] = useState(false);
  // Whether the cloud has confirmed this sign-in since the app opened, and when it last did.
  const confirmed = useRef(false);
  const confirmedAt = useRef(0);
  // Same person, same access: keep the object, so a routine re-check redraws nothing.
  const keep = useCallback((next: SignedInStaff) => setUser((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next)), []);

  const load = useCallback(async () => {
    // The session is stored on the device: no network needed to know who's signed in.
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session) { confirmed.current = false; setNeedsInternet(false); setUser(null); setLoading(false); return; }
    const cached = readCachedStaff(session.user.id);
    // Only POS Billdesk opens before the cloud answers; the other apps wait for it.
    const held = !!cached && !confirmed.current && !offlineStartAllowed(cached);
    if (cached && !held) { keep(cached); setLoading(false); }
    try {
      const fresh = await withTimeout(resolveStaff(session.user.id, session.user.email ?? ""), 8000);
      // The cloud says this person no longer belongs anywhere: the restaurant's data leaves the device.
      if (membershipWithdrawn(cached, fresh)) await clearAfterWithdrawal();
      confirmed.current = true;
      confirmedAt.current = Date.now();
      setNeedsInternet(false);
      keep(fresh);
      setLoading(false);
      writeCachedStaff(fresh, await freshGrant());
    } catch {
      // Held apps stay on the loading screen (nothing redirects) with a note that they need the internet.
      if (held) { setNeedsInternet(true); return; }
      // Offline or slow: keep the remembered role (re-checked until the cloud answers, see below).
      // A first sign-in on a new device needs the internet once. A screen already open is left alone.
      if (!cached) setUser((u) => u ?? { id: session.user.id, email: session.user.email ?? "", displayName: session.user.email?.split("@")[0] ?? "Staff", role: "unknown", restaurantId: null, restaurantName: "", memberships: [], login: loginForEmail(session.user.email), loginRow: null });
    }
    setLoading(false);
  }, [keep]);

  // A remembered sign-in the cloud could not confirm is asked about again every minute and the
  // moment the connection returns, so a removed login loses the device's data as soon as the cloud
  // can be reached; a confirmed one is asked again every half hour while the app stays open.
  useEffect(() => {
    const check = () => {
      if (recheckDue(confirmed.current, Date.now() - confirmedAt.current, typeof navigator === "undefined" || navigator.onLine !== false)) void load().catch(() => undefined);
    };
    const back = () => { void load().catch(() => undefined); };
    const timer = window.setInterval(check, 60_000);
    window.addEventListener("online", back);
    return () => { window.clearInterval(timer); window.removeEventListener("online", back); };
  }, [load]);

  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!(["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED"] as string[]).includes(event)) return;
      if (!session?.user) {
        writeCachedStaff(null);
        if (active) setUser(null);
        return;
      }
      // A fresh sign-in: hold staff screens on "loading" until we know who this is,
      // so they never mistake "signing in" for "signed out" and bounce back to the login page.
      const cached = readCachedStaff(session.user.id);
      const held = !!cached && !confirmed.current && !offlineStartAllowed(cached);
      if (event === "SIGNED_IN" && active) { if (cached && !held) setUser(cached); else setLoading(true); }
      void resolveStaff(session.user.id, session.user.email ?? "").then(async (resolved) => {
        if (membershipWithdrawn(cached, resolved)) await clearAfterWithdrawal();
        confirmed.current = true;
        confirmedAt.current = Date.now();
        void freshGrant().then((grant) => writeCachedStaff(resolved, grant));
        if (active) { setNeedsInternet(false); setUser(resolved); }
      }).catch(() => {
        if (held) { if (active) setNeedsInternet(true); return; }
        // Offline: keep what we have, or a minimal signed-in person.
        if (active && !cached) setUser((u) => u ?? { id: session.user.id, email: session.user.email ?? "", displayName: session.user.email?.split("@")[0] ?? "Staff", role: "unknown", restaurantId: null, restaurantName: "", memberships: [], login: loginForEmail(session.user.email), loginRow: null });
      }).finally(() => { if (active && !(held && !confirmed.current)) setLoading(false); });
    });
    void load().catch(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [load]);

  return (
    <AuthContext.Provider value={{ user, loading, refresh: load }}>
      {children}
      {needsInternet && loading ? (
        <div role="alert" className="fixed inset-0 z-[200] grid place-items-center bg-background p-6 text-center text-foreground">
          <div className="max-w-sm space-y-3">
            <h1 className="text-2xl">This screen needs the internet to open</h1>
            <p className="text-sm text-muted-foreground">We couldn't reach the cloud to check this sign-in. It opens by itself when the connection is back. Only POS Billdesk opens without the internet.</p>
            <button type="button" className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" onClick={() => { void load().catch(() => undefined); }}>Try again</button>
          </div>
        </div>
      ) : null}
    </AuthContext.Provider>
  );
}
