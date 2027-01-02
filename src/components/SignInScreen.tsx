import { tm } from "@/lib/tm";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LayoutDashboard, Store, Tablet } from "lucide-react";
import { supabase } from "@/lib/supabase-app";
import { signOutStaff } from "@/lib/staff-session";
import { Button } from "@/components/ui/button";
import { setAppMode, syncAppModeFromUrl, useChosenApp } from "@/lib/app-mode";
import { useStaff } from "@/lib/staff";
import { APPS, LOGINS, appsFor, emailFromInput, loginForEmail, type AppKind } from "@/lib/staff-login-logic";
import { DOORS, DOOR_LIST, doorOf, homeFor, rememberDoor, wrongDoorMessage, type Door } from "@/lib/login-doors";
import { freeDeviceFor } from "@/lib/device-switch";
import { productById } from "@/lib/products";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo-mark.png";
import { silent } from "@/lib/silent-route";

const APP_ICONS: Record<AppKind, typeof Store> = { manager: LayoutDashboard, pos: Store, waiter: Tablet };
const input = "mt-1 w-full rounded-xl border border-input bg-card px-3.5 py-3 text-base";

/** The outlets (id and product) a just-signed-in person belongs to. */
async function outletsOf(userId: string): Promise<{ id: string; product: string | null }[]> {
  const { data, error } = await supabase.from("restaurant_members").select("restaurant_id, restaurants(branding)").eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((row) => {
    const r = row as { restaurant_id: string; restaurants?: { branding?: unknown } | null };
    const b = r.restaurants?.branding;
    const p = b && typeof b === "object" ? (b as { product?: unknown }).product : undefined;
    return { id: r.restaurant_id, product: typeof p === "string" ? p : null };
  });
}

const DOMAIN_KEY = "xtsy-login-domain";
/** The restaurant domain last signed in with on this device (each restaurant has its own). */
function lastDomain(): string | null {
  try { return window.localStorage.getItem(DOMAIN_KEY); } catch { return null; }
}
function rememberDomain(email: string) {
  const domain = email.split("@")[1];
  // Only made-up restaurant domains; a personal address says nothing about the restaurant.
  if (!domain?.endsWith(".pos")) return;
  try { window.localStorage.setItem(DOMAIN_KEY, domain); } catch { /* ignore */ }
}

/** One sign-in page per XTSY POS model; `door` picks the product, its apps and its look. */
export function SignInScreen({ door }: { door: Door }) {
  const info = DOORS[door];
  const [elsewhere, setElsewhere] = useState<Door | null>(null);
  const navigate = useNavigate();
  const { user, loading, refresh } = useStaff();
  useEffect(() => { syncAppModeFromUrl(); }, []);
  const picked = useChosenApp();
  const chosen: AppKind | null = picked && info.apps.includes(picked) ? picked : null;
  const [submitting, setSubmitting] = useState(false);
  const nameOf = (a: AppKind) => info.appNames[a] ?? { name: APPS[a].name, for: APPS[a].for };

  // Already signed in on this device: open the app, at the right door for the outlet's product.
  useEffect(() => {
    if (loading || !user || submitting) return;
    const own = doorOf(user.product);
    // Signed in to another product on this device: say so and offer to sign out, never bounce silently.
    if (user.restaurantId && own !== door) { setElsewhere(own); return; }
    const apps = appsFor(user.login, user.role === "unknown" ? null : user.role).filter((a) => info.apps.includes(a));
    const target: AppKind = chosen && apps.includes(chosen) ? chosen : apps[0] ?? chosen ?? "manager";
    setAppMode(target);
    rememberDoor(door);
    void navigate({ to: silent(user.role === "kitchen" ? "/tables" : homeFor(door, target)), replace: true });
  }, [loading, user, submitting, chosen, navigate, door, info.apps]);

  const app = chosen;
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  // A password the browser filled in (saved earlier on this device) is never shown on screen: on a
  // shared counter anyone could tap Show. Show works only for a password typed here by hand.
  const keyed = useRef(false);
  const [autofilled, setAutofilled] = useState(false);
  const onPassword = (value: string) => {
    const byHand = keyed.current;
    keyed.current = false;
    setPassword(value);
    if (!value) { setAutofilled(false); return; }
    if (!byHand) { setAutofilled(true); setShow(false); }
  };
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Each app suggests its login on this device's restaurant domain; a new device suggests none.
  useEffect(() => { if (app && !login) { const domain = lastDomain(); if (domain) setLogin(`${APPS[app].login}@${domain}`); } }, [app, login]);

  const pickApp = (a: AppKind) => {
    try { window.sessionStorage.removeItem("xtsy-app"); } catch { /* ignore */ }
    window.location.assign(`${info.path}?app=${a}`);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = emailFromInput(login, lastDomain() ?? undefined);
    if (!email || !password) return;
    setBusy(true);
    setSubmitting(true);
    setMessage("");
    try {
      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) {
        setMessage(/invalid login credentials/i.test(result.error.message) ? "That login or password isn't right." : /fetch|network/i.test(result.error.message) ? "No internet. The first sign-in on a device needs a connection." : result.error.message);
        return;
      }
      // Each product has its own door: a restaurant login can't open the property app, and back.
      const outlets = await outletsOf(result.data.user.id).catch(() => null);
      const wrong = outlets ? wrongDoorMessage(door, outlets.map((o) => o.product)) : null;
      if (wrong) { await signOutStaff(); setMessage(wrong); return; }
      // This device may still hold another outlet's copy (e.g. the preview after TAB Bistro): clear it if safe.
      const blocked = outlets?.length ? await freeDeviceFor(outlets.map((o) => o.id)) : null;
      if (blocked) { await signOutStaff(); setMessage(blocked); return; }
      const internal = loginForEmail(email);
      const own = appsFor(internal, null);
      if (app && internal && !own.includes(app)) {
        await signOutStaff();
        setMessage(`${LOGINS[internal].label} uses ${nameOf(own[0] as AppKind).name}, not ${nameOf(app).name}.`);
        return;
      }
      const target = app ?? (internal ? LOGINS[internal].app : "manager");
      setAppMode(target);
      rememberDomain(email);
      rememberDoor(door);
      await refresh();
      await navigate({ to: silent(homeFor(door, target)), replace: true });
    } finally {
      setBusy(false);
      setSubmitting(false);
    }
  };

  const AppIcon = app ? APP_ICONS[app] : Store;
  const brand = info.name;
  const sub = "POS by XTSY";
  const others = DOOR_LIST.filter((d) => d.product !== door && d.open);
  const otherLinks = <>{others.map((d, i) => <span key={d.product}>{i ? " · " : ""}<a className="underline" href={d.path}>{d.name} sign-in</a></span>)}</>;
  const signOutHere = async () => {
    setBusy(true);
    try { await signOutStaff(); } finally { window.location.replace(info.path); }
  };
  return (
    <main className={"grid min-h-screen bg-background lg:grid-cols-[1fr_minmax(26rem,34rem)]"}>
      <aside className={"hidden flex-col justify-between p-10 lg:flex bg-sidebar text-sidebar-foreground"}>
        <div className="dark flex items-center gap-3"><img src={logo} alt="" width={36} height={36} className="brightness-0 invert" /><span><span className="font-brand block text-2xl leading-none">{tm(brand)}</span><span className={"text-[11px] font-semibold tracking-[0.06em] text-primary"}>{tm(sub)}</span></span></div>
        <div className="max-w-md">
          <p className="font-brand text-5xl leading-[1.02]">{app ? nameOf(app).name : info.pitch}</p>
          <p className="mt-4 opacity-75">{app ? nameOf(app).for : info.pitchBody}</p>
        </div>
        <div className="flex items-center justify-between text-xs opacity-60">
          <span>{others.length ? <>Other XTSY POS models: {otherLinks}</> : null}</span>
          <span>Made with <span role="img" aria-label="love" className="text-[#ff375f]">❤️</span> by XTSY™</span>
        </div>
      </aside>

      <div className="flex items-center justify-center p-4">
        <section className="w-full max-w-sm">
          <div className="flex items-center gap-3 lg:hidden"><img src={logo} alt="" width={36} height={36} className="rounded-[10px]" /><span><span className="font-brand block text-xl leading-none">{tm(brand)}</span><span className="text-[10px] font-semibold tracking-[0.06em] text-primary">{tm(sub)}</span></span></div>

          <div className="mt-6 flex items-center gap-3 lg:mt-0">
            <span className="grid size-11 place-items-center rounded-2xl bg-primary-tint text-primary"><AppIcon className="size-5" /></span>
            <div>
              <h1 className="text-2xl font-bold leading-tight">Sign in</h1>
              <p className="text-sm text-muted-foreground">{!info.open ? `${info.name} · coming soon` : app ? nameOf(app).name : `${info.name} · choose your screen`}</p>
            </div>
          </div>

          {elsewhere ? (
            <div className="mt-6 rounded-2xl border border-border bg-card p-4" role="status">
              <p className="font-semibold">This device is signed in to {user?.restaurantName ?? "another outlet"} on {productById(elsewhere).name}.</p>
              <p className="mt-1 text-sm text-muted-foreground">Each XTSY POS model has its own sign-in. To use {info.name} here, sign out first; nothing that has reached the cloud is lost.</p>
              <div className="mt-4 grid gap-2">
                <Button disabled={busy} onClick={() => void signOutHere()}>{busy ? "Signing out…" : `Sign out and use ${info.name}`}</Button>
                <a href={DOORS[elsewhere].path} className="inline-flex h-10 items-center justify-center rounded-full border border-border text-sm font-semibold hover:bg-secondary">Open {productById(elsewhere).name} instead</a>
              </div>
            </div>
          ) : !info.open ? (
            <div className="mt-6 rounded-2xl border border-border bg-card p-4">
              <p className="font-semibold">{info.name} is coming soon.</p>
              <p className="mt-1 text-sm text-muted-foreground">{info.pitchBody.replace(/ Coming soon\.$/, "")} Sign-in opens here when it launches.</p>
            </div>
          ) : !app ? (
            <div className="mt-5 grid gap-2" role="radiogroup" aria-label="Screen">
              {info.apps.map((a) => {
                const Icon = APP_ICONS[a];
                return (
                  <button key={a} type="button" role="radio" aria-checked={false} onClick={() => pickApp(a)}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5 text-left hover:border-primary">
                    <Icon className="size-5 shrink-0 text-primary" />
                    <span><span className="block font-semibold">{nameOf(a).name}</span><span className="block text-xs text-muted-foreground">{nameOf(a).for}</span></span>
                  </button>
                );
              })}
            </div>
          ) : (
            <form className="mt-6 space-y-3" onSubmit={(event) => void submit(event)}>
              <label className="block text-sm font-medium">Login
                <input autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} required maxLength={120} value={login} onChange={(e) => setLogin(e.target.value)} placeholder="billdesk@yourrestaurant.pos" className={input} />
              </label>
              <label className="block text-sm font-medium">Password
                <span className="relative block">
                  <input autoComplete="current-password" type={show && !autofilled ? "text" : "password"} required maxLength={72} value={password} onKeyDown={() => { keyed.current = true; }} onChange={(e) => onPassword(e.target.value)} autoFocus className={cn(input, "pr-16")} />
                  {autofilled ? null : <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-2 top-1/2 mt-0.5 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-primary">{show ? "Hide" : "Show"}</button>}
                </span>
              </label>
              {message ? <p role="status" className="text-sm text-destructive">{message}</p> : null}
              <Button disabled={busy || !login.trim() || !password} className="h-12 w-full text-base" type="submit">{busy ? "Signing in…" : "Sign in"}</Button>
              <div className="flex items-center justify-between pt-1">
                <button type="button" className="text-sm font-semibold text-primary" onClick={() => setMessage("Passwords are managed by XTSY. Ask your admin; the admin resets them through XTSY support.")}>Forgot password?</button>
                <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => { try { window.sessionStorage.removeItem("xtsy-app"); } catch { /* ignore */ } window.location.assign(info.path); }}>Other screen</button>
              </div>
            </form>
          )}
          {info.open ? <p className="mt-8 text-center text-xs text-muted-foreground">Once signed in, this device stays signed in and keeps working offline.</p> : null}
          <p className="mt-3 text-center text-xs text-muted-foreground lg:hidden">
            {otherLinks}
          </p>
        </section>
      </div>
    </main>
  );
}
