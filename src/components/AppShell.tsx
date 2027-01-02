import { tm } from "@/lib/tm";
import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useMarketingAccess, useMarketingOutbox } from "@/lib/marketing-access";
import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  BedDouble,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChefHat,
  Gauge,
  Hotel,
  ClipboardList,
  LayoutDashboard,
  LayoutGrid,
  LogIn,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  Tablet,
  Users,
  UtensilsCrossed,
  Wifi,
  WifiOff,
} from "lucide-react";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ROLE_LABELS, isAdmin, useModelProfile, useStaff } from "@/lib/staff";
import { productById, productOf } from "@/lib/products";
import { signOutStaff } from "@/lib/staff-session";
import {
  getLiveStatus,
  getSyncSnapshot,
  onLiveStatus,
  saveSyncError,
} from "@/lib/sync-status";
import { diagnoseCloudSync } from "@/lib/sync-diagnosis.functions";
import logo from "@/assets/logo-mark.png";
import { getDb } from "@/lib/db";
import { safeToSignOut } from "@/lib/unsent";
import { useRestaurantSettings } from "@/lib/use-settings";
import { AdminCodeButton, PinGate, PolicySync } from "@/components/PinGate";
import { usePolicy } from "@/lib/use-policy";
import { can, screenPermitted } from "@/lib/permissions";
import { currentDevice, setAppMode, syncAppModeFromUrl, useAppMode } from "@/lib/app-mode";
import { touchTerminal, useTerminalStatus } from "@/lib/terminal-actions";
import { isLovablePreview } from "@/lib/preview-host";
import { isSupportSession } from "@/lib/support-session";
import { SupportBanner } from "./SupportBanner";
import { LaunchSplash, XtsyLoader } from "./LaunchSplash";
import { launchPlaysOn } from "@/lib/launch-logic";
import { CloudStuckNotice } from "./CloudStuckNotice";
import {
  APP_DEVICES,
  APPS,
  accessProblem,
  appInfo,
  appLink,
  appsFor,
  appsOfProduct,
  type AppKind,
} from "@/lib/staff-login-logic";
import { isTestBrowser } from "@/lib/test-browser";
import { toast } from "sonner";
import { applyAppUpdate, checkForAppUpdate, currentBuildId } from "@/lib/app-update";
import { broadcastSyncAll } from "@/lib/terminal-signal";
import { isFramedPath } from "@/lib/framed-paths";
import { useEntitlements } from "@/lib/use-entitlements";
import {
  SEAT_APPS,
  featureOn,
  seatAppsFor,
  subscriptionText,
  whatsappLink,
  type Feature,
} from "@/lib/plans";
import { AppUpdateWatcher } from "./AppUpdateWatcher";
import { CounterSetupPrompt } from "./CounterSetupPrompt";
import { signInPath } from "@/lib/login-doors";
import { silent } from "@/lib/silent-route";
import { setUrlModel, urlModelOf } from "@/lib/public-urls";
import { useHostelName } from "@/lib/front-desk/use-hostel-name";

// These tools are useful after the floor is visible, but their dialogs and report/history
// dependencies must not be parsed with the first staff frame.
const InstallButton = lazy(() =>
  import("@/components/AppInstall").then((m) => ({ default: m.InstallButton })),
);
const GuestOrdersButton = lazy(() =>
  import("@/components/GuestOrders").then((m) => ({ default: m.GuestOrdersButton })),
);
const AdminAlerts = lazy(() =>
  import("@/components/AdminAlerts").then((m) => ({ default: m.AdminAlerts })),
);
const OutletSwitcher = lazy(() =>
  import("@/components/OutletSwitcher").then((m) => ({ default: m.OutletSwitcher })),
);
const SyncConflictAlert = lazy(() =>
  import("@/components/SyncConflictAlert").then((m) => ({ default: m.SyncConflictAlert })),
);
const TerminalWaiting = lazy(() =>
  import("./TerminalApproval").then((m) => ({ default: m.TerminalWaiting })),
);
const SubscriptionExpired = lazy(() =>
  import("./SubscriptionExpired").then((m) => ({ default: m.SubscriptionExpired })),
);

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/", label: "Bill", icon: ClipboardList },
  { to: "/tables", label: "Tables", icon: LayoutGrid },
  { to: "/menu", label: "Menu", icon: UtensilsCrossed },
  { to: "/frontdesk", label: "Front Desk", icon: BedDouble },
  { to: "/kitchen", label: "Kitchen", icon: ChefHat },
  { to: "/stock", label: "Purchase", icon: Package },
  { to: "/accounts", label: "Accounts", icon: BookOpen },
  { to: "/customers", label: "Guests", icon: Users },
  { to: "/reports", label: "Summary", icon: BarChart3 },
  { to: "/marketing", label: "Marketing", icon: Sparkles },
  { to: "/brand", label: "Brand", icon: Building2 },
  { to: "/waiter", label: "Waiter", icon: Tablet },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

type NavPath = (typeof NAV)[number]["to"];

/** The hostel's own section (owner, 2 Jan 2027): never listed among the restaurant's screens. */
const HOSTEL_SCREENS: readonly NavPath[] = ["/frontdesk"];

/** Screens each role may open. */
const ROLE_SCREENS: Record<string, NavPath[]> = {
  owner: NAV.map((n) => n.to),
  manager: NAV.map((n) => n.to),
  kitchen: ["/kitchen", "/stock", "/settings"],
  captain: ["/waiter", "/", "/tables", "/menu", "/settings"],
  cashier: [
    "/",
    "/dashboard",
    "/tables",
    "/frontdesk",
    "/menu",
    "/stock",
    "/customers",
    "/reports",
    "/kitchen",
    "/settings",
  ],
};

/** Reception's screens also follow Settings → Roles. */
function policyAllows(role: string, to: NavPath): boolean {
  if (role !== "cashier") return true;
  if (to === "/dashboard") return can({ role }, "dashboard.view");
  if (to === "/settings") return can({ role }, "settings.open");
  if (to === "/tables" || to === "/") return true; // bills open from Tables, so Reception always has it
  if (to === "/menu" || to === "/stock" || to === "/customers" || to === "/reports")
    return screenPermitted(role, to);
  return true;
}

/** Screens that need a plan feature (all others come with every plan). */
// The kitchen screen is off until XTSY switches it on for the restaurant, so it fails closed (see DEFAULT_OFF).
const SCREEN_FEATURE: Partial<Record<string, Feature>> = {
  "/dashboard": "insights",
  "/stock": "purchases",
  "/marketing": "marketing",
  "/waiter": "waiter_app",
  "/kitchen": "kds",
  "/brand": "multi_outlet",
  "/accounts": "accounting",
};

/** Screens each app shows, in menu order. */
const APP_SCREENS: Record<AppKind, NavPath[]> = {
  manager: [
    "/dashboard",
    "/frontdesk",
    "/menu",
    "/stock",
    "/accounts",
    "/customers",
    "/reports",
    "/marketing",
    "/brand",
    "/settings",
  ],
  // Marketing shows on a POS terminal only after the admin enables that terminal (Settings → Terminals).
  pos: [
    "/tables",
    "/frontdesk",
    "/customers",
    "/menu",
    "/stock",
    "/reports",
    "/dashboard",
    "/kitchen",
    "/marketing",
    "/settings",
  ],
  waiter: ["/waiter"],
};

function screensFor(
  role: string | undefined,
  app: AppKind = "manager",
): readonly NavPath[] {
  // Signed out, or signed in without a restaurant yet: no screens.
  if (!role || role === "unknown") return [];
  const allowed = ROLE_SCREENS[role] ?? [];
  if (role === "kitchen") return ["/tables", "/stock", "/settings"];
  return APP_SCREENS[app].filter(
    (to) => to !== "/kitchen" && allowed.includes(to) && policyAllows(role, to),
  );
}

/** Sync status chip and Sync window. `statusOnly` leaves out the staff name and sign-out (Waiter Pro has its own). */
export function SyncChip({ statusOnly = false }: { statusOnly?: boolean } = {}) {
  const [online, setOnline] = useState(true);
  const [open, setOpen] = useState(false);
  // Closing the Sync window always hands focus back to the status button, however it was closed.
  const statusButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [description, setDescription] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [diagnosing, setDiagnosing] = useState(false);
  const staff = useStaff().user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const snapshot = useLiveQuery(
    async () => {
      await getDb().outbox.count();
      await getDb().meta.toArray();
      return getSyncSnapshot();
    },
    [],
    { pendingOrders: 0, lastSyncAt: null, error: "", notice: "", pendingStock: 0 },
  );
  const pending = snapshot.pendingOrders + snapshot.pendingStock;
  const live = useSyncExternalStore(onLiveStatus, getLiveStatus, () => "off" as const);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const restaurantId = staff?.restaurantId ?? null;
  const [checking, setChecking] = useState(false);

  const retry = async () => {
    if (!staff) {
      await navigate({ to: signInPath() });
      return;
    }
    if (!restaurantId) return;
    if (!online) {
      await saveSyncError(
        new Error("No internet connection. Orders remain safely stored on this device."),
      );
      return;
    }
    setBusy(true);
    try {
      const { requeueHeldRecords, syncCloudData } = await import("@/lib/cloud-sync");
      await requeueHeldRecords();
      await syncCloudData(restaurantId);
      // Guest requests and bookings live in their own Supabase tables, not restaurant_records.
      // Refresh those queries explicitly so Sync now updates Bookings too.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["guest-orders", restaurantId] }),
        queryClient.invalidateQueries({ queryKey: ["guest-order-history", restaurantId] }),
        queryClient.invalidateQueries({ queryKey: ["account"] }),
      ]);
    } catch (error) {
      await saveSyncError(error);
      setBusy(false);
      return;
    }
    // This device's data is up and down: tell every other open terminal to sync data and app now too.
    const others = await broadcastSyncAll("manual");
    const all = others ? " on all terminals" : "";
    // Then bring this device onto the latest published app.
    try {
      setChecking(true);
      if (await checkForAppUpdate()) {
        toast.success(`Synced${all}. Updating to the latest app version…`);
        window.setTimeout(() => {
          void applyAppUpdate();
        }, 900);
        return;
      }
      toast.success(`Synced${all} · this app is up to date`);
    } catch {
      toast.success(`Synced${all}. Couldn't check for an app update; try again shortly.`);
    } finally {
      setChecking(false);
      setBusy(false);
    }
  };
  const runDiagnosis = async () => {
    if (!description.trim() || !isAdmin(staff)) return;
    setDiagnosing(true);
    setDiagnosis("");
    try {
      const result = await diagnoseCloudSync({
        data: { description: description.trim(), errorDetails: snapshot.error.slice(0, 350) },
      });
      setDiagnosis(result.diagnosis);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Diagnosis is unavailable right now.";
      setDiagnosis(text.slice(0, 350));
    } finally {
      setDiagnosing(false);
    }
  };
  const signOut = async () => {
    if (!(await safeToSignOut(staff?.restaurantId))) return;
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOutStaff();
    await navigate({ to: signInPath(), replace: true });
  };

  const [buildId, setBuildId] = useState("");
  useEffect(() => {
    if (open) setBuildId(currentBuildId());
  }, [open]);
  const tone =
    !online || snapshot.error
      ? "border-gold/60 bg-gold/15 text-warning"
      : "border-border bg-card text-foreground";
  const label = !online
    ? "Offline"
    : snapshot.error
      ? "Sync needs attention"
      : pending
        ? `${pending} to sync`
        : !staff
          ? "This device only"
          : live === "reconnecting"
            ? "Reconnecting…"
            : live === "live"
              ? "Live"
              : "Synced";

  return (
    <>
      <div className="flex items-center gap-2">
        {staff && !statusOnly ? (
          <span className="hidden text-right text-xs leading-tight sm:block">
            <span className="block font-semibold">{staff.displayName}</span>
            <span className="text-muted-foreground">
              {staff.role === "unknown" ? "No restaurant yet" : ROLE_LABELS[staff.role]}
            </span>
          </span>
        ) : null}
        <Button
          ref={statusButton}
          size="sm"
          variant="outline"
          onClick={() => setOpen(true)}
          className={`gap-1.5 ${tone}`}
          aria-label={`Sync status: ${label}`}
        >
          {online ? (
            live === "live" && !snapshot.error && !pending ? (
              <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            ) : (
              <Wifi className="size-3.5" />
            )
          ) : (
            <WifiOff className="size-3.5" />
          )}
          <span className="hidden sm:inline">{label}</span>
          {busy ? <RefreshCw className="size-3 animate-spin" /> : null}
          {snapshot.error ? <AlertTriangle className="size-3.5" /> : null}
        </Button>
        {statusOnly ? null : staff ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => void signOut()}
          >
            <LogOut />
          </Button>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => void navigate({ to: signInPath() })}>
            <LogIn />
            Sign in
          </Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-h-[90vh] max-w-lg overflow-y-auto"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            statusButton.current?.focus({ preventScroll: true });
          }}
        >
          {/* The dialog's own ✕ closes it; a second Close button sat on top of it. */}
          <div className="pr-8">
            <DialogTitle>Sync</DialogTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Bills are saved on this device first, so billing never stops when the internet does.
              Sync now syncs every open terminal and updates them all to the latest published
              version.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Version <span className="font-mono">{buildId}</span> — every counter should show the
              same version.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border p-3">
              <div className="text-xs text-muted-foreground">Bills waiting to upload</div>
              <div className="mt-1 text-2xl font-bold">{snapshot.pendingOrders}</div>
            </div>
            <div className="rounded-lg border border-border p-3">
              <div className="text-xs text-muted-foreground">Other changes waiting</div>
              <div className="mt-1 text-2xl font-bold">{snapshot.pendingStock}</div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            Last synced:{" "}
            {snapshot.lastSyncAt
              ? format(new Date(snapshot.lastSyncAt), "dd MMM yyyy, h:mm a")
              : "not yet"}
          </p>
          {snapshot.error ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              <strong className="flex items-center gap-2">
                <AlertTriangle className="size-4" />
                Sync needs attention
              </strong>
              <p className="mt-1 break-words">{snapshot.error}</p>
            </div>
          ) : null}

          {!staff ? (
            <p className="text-sm text-muted-foreground">
              Sign in to share bills, tables and kitchen tickets with your other devices.
            </p>
          ) : null}
          <Button
            onClick={() => void retry()}
            disabled={busy || !online || (!!staff && !restaurantId)}
            className="w-full"
          >
            <RefreshCw className={`size-4 ${busy ? "animate-spin" : ""}`} />
            {checking
              ? "Checking for app update…"
              : busy
                ? "Syncing…"
                : staff
                  ? "Sync now"
                  : "Sign in to sync"}
          </Button>
          {isAdmin(staff) ? (
            <section className="border-t border-border pt-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="size-4 text-primary" />
                Ask AI about a sync problem
              </h3>
              <label className="mt-3 block text-sm">
                What happened?
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value.slice(0, 1200))}
                  maxLength={1200}
                  rows={3}
                  placeholder="For example: bills have stayed waiting since the Wi-Fi came back."
                  className="mt-1 w-full resize-y rounded-lg border border-input bg-card p-3"
                />
              </label>
              <Button
                variant="secondary"
                className="mt-2 w-full"
                disabled={diagnosing || description.trim().length < 5}
                onClick={() => void runDiagnosis()}
              >
                {diagnosing ? "Checking…" : "Suggest a fix"}
              </Button>
              {diagnosis ? (
                <div
                  role="status"
                  className="mt-3 whitespace-pre-wrap rounded-lg bg-secondary p-3 text-sm"
                >
                  {diagnosis}
                </div>
              ) : null}
            </section>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Shown to a signed-in account that isn't part of the restaurant. */
function NotLinked() {
  const { user, refresh } = useStaff();
  return (
    <div className="mx-auto max-w-md p-4 py-12 text-center">
      <Store className="mx-auto size-7 text-primary" />
      <h1 className="mt-3 text-xl font-bold">This login isn't linked to the restaurant</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        <strong className="text-foreground">{user?.email}</strong> has no access right now. Sign in
        as admin and check Settings → Logins.
      </p>
      <Button variant="outline" className="mt-5" onClick={() => void refresh()}>
        <RefreshCw />
        Check again
      </Button>
    </div>
  );
}

/** Wrong app, wrong device, or a login that's switched off. */
function AccessBlocked({ problem, own }: { problem: string; own: AppKind | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useStaff();
  const ownInfo = own ? appInfo(own) : null;
  const signOut = async () => {
    if (!(await safeToSignOut(user?.restaurantId))) return;
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOutStaff();
    await navigate({ to: signInPath(), replace: true });
  };
  return (
    <div className="grid min-h-screen place-items-center bg-background p-6">
      <div className="max-w-sm text-center">
        <ShieldCheck className="mx-auto size-8 text-primary" />
        <h1 className="mt-3 text-xl font-bold">Not available here</h1>
        <p className="mt-2 text-sm text-muted-foreground">{problem}</p>
        <div className="mt-5 flex flex-col gap-2">
          {own && ownInfo ? (
            <Button
              onClick={() => {
                setAppMode(own);
                void navigate({ to: silent(ownInfo.home as "/tables") });
              }}
            >
              <ArrowRightLeft />
              Open {ownInfo.name}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void signOut()}>
            <LogOut />
            Sign in with another login
          </Button>
        </div>
      </div>
    </div>
  );
}

type Tone = "light" | "dark";
const FrameContext = createContext<((tone: Tone) => void) | null>(null);
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Mounted once in the root around staff pages, so moving between pages swaps
 * only the page: the sidebar, header, sync chip and live orders connection
 * stay put instead of being rebuilt on every tap.
 */
export function PersistentFrame({ children, onContentReady, backgroundReady }: { children: ReactNode; onContentReady: () => void; backgroundReady: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [tone, setTone] = useState<Tone>("light");
  const { user, loading } = useStaff();
  useEffect(() => {
    if (loading || !user || backgroundReady) return;
    const timer = window.setTimeout(onContentReady, 2000);
    return () => window.clearTimeout(timer);
  }, [loading, user, backgroundReady, onContentReady]);
  // Shared screens (guests, settings) show under this product's folder: /hostel/guests, /restaurant/guests.
  if (user) setUrlModel(urlModelOf(user.product));
  const navigate = useNavigate();
  const framed = isFramedPath(pathname);
  const staffApp = framed || pathname === "/waiter";
  // The intro belongs to the initial app launch, never a later in-app navigation.
  // In particular, starting on Tables skips it for this whole mounted session.
  const launchPath = useRef(pathname);
  const showLaunch = staffApp && launchPlaysOn(launchPath.current);
  const app = useAppMode(user);
  useEffect(() => {
    syncAppModeFromUrl();
  }, [pathname]);
  const terminal = useTerminalStatus();
  const plan = useEntitlements();
  // Check in on start, every 5 minutes and when the connection comes back.
  const rid = user?.restaurantId ?? null;
  useEffect(() => {
    if (!rid) return;
    // Automated regression browsers don't register as terminals.
    if (isTestBrowser()) return;
    const touch = () => {
      void touchTerminal(rid, app, currentDevice());
    };
    touch();
    const timer = window.setInterval(touch, 5 * 60_000);
    window.addEventListener("online", touch);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", touch);
    };
  }, [rid, app]);
  // Internal system: every staff screen needs a signed-in person.
  useEffect(() => {
    if (staffApp && !loading && !user) void navigate({ to: signInPath(), replace: true });
  }, [staffApp, loading, user, navigate]);
  if (staffApp && (loading || !user)) {
    return (
      <>
        {showLaunch ? <LaunchSplash /> : null}
        <XtsyLoader />
      </>
    );
  }
  // The subscription ran out (7-day grace included) or XTSY paused it: the whole outlet stops,
  // and only XTSY (the super admin) can switch it back on. Data stays safe on the devices.
  if (staffApp && user && plan && !plan.live && !isLovablePreview()) {
    return (
      <Suspense fallback={<XtsyLoader />}>
        <SubscriptionExpired
          plan={plan}
          admin={isAdmin(user)}
          restaurantName={user.restaurantName || "This restaurant"}
        />
      </Suspense>
    );
  }
  // A terminal the admin blocked stops working for staff; the admin can still sign in to fix it.
  if (staffApp && user && terminal === "blocked" && !isAdmin(user)) {
    return (
      <AccessBlocked
        problem="This terminal is blocked by the admin. Ask the admin to release or unblock it in Settings → Terminals."
        own={null}
      />
    );
  }
  // Beyond the plan's device seats for this app: wait for a seat (the owner's own devices never wait).
  if (staffApp && user && terminal === "over_plan") {
    const seatApp = pathname.startsWith("/waiter") ? "waiter" : app;
    return (
      <AccessBlocked
        problem={`${plan ? `Your ${plan.planName} plan` : "Your plan"} has no free ${(Object.fromEntries(seatAppsFor(user.product)) as Record<string, string>)[seatApp] ?? SEAT_APPS[seatApp]} device left. Ask the admin to release an old device in Settings → Terminals, or contact XTSY to add more.`}
        own={null}
      />
    );
  }
  // Waiter Pro comes with Pro and Enterprise / Brand.
  if (staffApp && user && pathname.startsWith("/waiter") && !featureOn(plan, "waiter_app")) {
    return (
      <AccessBlocked
        problem={`Waiter Pro isn't part of the ${plan?.planName ?? "current"} plan. It comes with Pro and Enterprise / Brand: contact XTSY to upgrade.`}
        own={appsFor(user.login, user.role).find((a) => a !== "waiter") ?? null}
      />
    );
  }
  // Each login keeps to its own app and devices, as the admin set them.
  // XTSY support sees the user's app on whatever computer it uses: no app/device rule, no approval.
  const support = isSupportSession();
  const problem =
    staffApp && user && !support && (user.login || user.role !== "unknown")
      ? accessProblem({
          login: user.login,
          role: user.role === "unknown" ? null : user.role,
          row: user.loginRow,
          app: pathname.startsWith("/waiter") ? "waiter" : app,
          device: currentDevice(),
        })
      : null;
  if (problem && user) {
    // Offer another app this login may use that runs on this kind of device (never the one it can't open here).
    const here = pathname.startsWith("/waiter") ? "waiter" : app;
    const other =
      appsFor(user.login, user.role).find(
        (a) => a !== here && APP_DEVICES[a].includes(currentDevice()),
      ) ?? null;
    return <AccessBlocked problem={problem} own={other} />;
  }
  // A device seen for the first time waits for the admin to approve and name it (admin devices are approved at once).
  if (
    staffApp &&
    user &&
    rid &&
    terminal === "pending" &&
    !support &&
    !isTestBrowser() &&
    !isLovablePreview()
  ) {
    return (
      <Suspense fallback={<XtsyLoader />}>
        <TerminalWaiting
          restaurantId={rid}
          app={pathname.startsWith("/waiter") ? "waiter" : app}
          device={currentDevice()}
        />
      </Suspense>
    );
  }
  const gates = staffApp ? (
    <>
      {showLaunch ? <LaunchSplash /> : null}
      <CloudStuckNotice />
      <SupportBanner />
      <PolicySync />
      <PinGate />
    </>
  ) : null;
  if (!framed)
    return (
      <>
        {gates}
        {children}
      </>
    );
  return (
    <FrameContext.Provider value={setTone}>
      {gates}
      <Frame tone={tone} backgroundReady={backgroundReady}>{children}</Frame>
    </FrameContext.Provider>
  );
}

/** Pages wrap themselves in AppShell; inside the persistent frame it only sets the page's tone. */
export function AppShell({ children, tone = "light" }: { children: ReactNode; tone?: Tone }) {
  const setTone = useContext(FrameContext);
  useIsoLayoutEffect(() => {
    setTone?.(tone);
  }, [setTone, tone]);
  if (setTone) return <>{children}</>;
  return <Frame tone={tone}>{children}</Frame>;
}

const WIDE_KEY = "xtsy-sidebar-wide";

function Frame({ children, tone, backgroundReady = true }: { children: ReactNode; tone: Tone; backgroundReady?: boolean }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // The menu opens with labels or stays a slim icon rail; each device remembers its choice.
  // Read before the first paint: the frame only ever renders in the browser (after sign-in is known),
  // and opening slim then widening pushed the whole screen sideways on every open.
  const [wide, setWide] = useState(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(WIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleWide = () =>
    setWide((w) => {
      try {
        window.localStorage.setItem(WIDE_KEY, w ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !w;
    });
  const { user } = useStaff();
  const settings = useRestaurantSettings();
  const restaurantName = settings.name || user?.restaurantName || "";
  const needsRestaurant = !!user && !user.restaurantId && pathname !== "/settings";
  const app = useAppMode(user);
  usePolicy();
  const marketing = useMarketingAccess(user?.role);
  useMarketingOutbox(backgroundReady && marketing.denied === null); // queued changes upload after first content, even off Marketing
  const plan = useEntitlements();
  const { rooms } = useModelProfile();
  const notInPlan = (to: string) => {
    const f = SCREEN_FEATURE[to];
    return f !== undefined && !featureOn(plan, f);
  };
  const allowed = screensFor(user?.role, app).filter(
    (to) =>
      !notInPlan(to) &&
      (to !== "/frontdesk" || rooms) && // outlets that also run a hostel or hotel
      (to !== "/marketing" || marketing.denied === null || marketing.denied === "loading"),
  );
  // Owners and managers see when the subscription needs attention; billing itself never stops.
  const planNotice =
    isAdmin(user) &&
    plan &&
    !plan.complimentary &&
    (!plan.live ||
      plan.status === "past_due" ||
      plan.status === "suspended" ||
      plan.status === "cancelled" ||
      (plan.paidUntil !== null && Date.parse(plan.paidUntil) < Date.now() + 5 * 86_400_000));
  const screens = NAV.filter((n) => allowed.includes(n.to)).sort(
    (a, b) => allowed.indexOf(a.to) - allowed.indexOf(b.to),
  );
  const nav = screens.filter((n) => !HOSTEL_SCREENS.includes(n.to));
  const hostelNav = screens.filter((n) => HOSTEL_SCREENS.includes(n.to));
  const hostel = tm(useHostelName(hostelNav.length > 0));
  const otherApps = (appsFor(user?.login ?? null, user?.role) as AppKind[]).filter(
    (a) => a !== app && a !== "waiter",
  );
  const appName = appInfo(app);
  // A bill ("/") belongs to Tables: it only opens from a table or a counter order there.
  // The longest matching screen wins.
  const current =
    pathname === "/"
      ? NAV.find((n) => n.to === "/tables")
      : NAV.filter((n) => n.to !== "/" && pathname.startsWith(n.to)).sort(
          (a, b) => b.to.length - a.to.length,
        )[0];
  const inHostel = !!current && hostelNav.some((n) => n.to === current.to);
  const blocked = !!current && !allowed.includes(current.to);
  const home = nav[0]?.to ?? "/tables";
  // POS Manager opens on the dashboard; on a plan without it, start on the first screen it has.
  const navigateTo = useNavigate();
  useEffect(() => {
    if (plan && current?.to === "/dashboard" && notInPlan("/dashboard") && home !== "/dashboard")
      void navigateTo({ to: silent(home), replace: true });
  }, [plan, current?.to, home]); // eslint-disable-line react-hooks/exhaustive-deps -- notInPlan/navigateTo are stable for this check
  const needsDetails =
    isAdmin(user) && !settings.updatedAt && pathname !== "/settings" && pathname !== "/setup";

  const sideItem = ({ to, label, icon: Icon }: (typeof NAV)[number]) => {
    const active = current?.to === to || (to === "/tables" && pathname === "/");
    return (
      <Link
        key={to}
        to={silent(to)}
        aria-current={active ? "page" : undefined}
        title={wide ? undefined : label}
        className={`relative flex items-center rounded-[10px] font-medium transition-colors ${wide ? "gap-3 px-3 py-2.5 text-sm" : "flex-col gap-1 px-1 py-2 text-[10.5px]"} ${active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/65 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"}`}
      >
        {active ? (
          <span
            className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-sidebar-primary"
            aria-hidden="true"
          />
        ) : null}
        <Icon
          className={wide ? "size-[1.15rem] shrink-0" : "size-[1.3rem]"}
          strokeWidth={active ? 2.2 : 1.8}
        />
        <span className="truncate">{label}</span>
      </Link>
    );
  };
  const sideHeading = (text: string) =>
    wide ? (
      <p className="px-3 pb-1 pt-1 text-[11px] font-semibold leading-snug text-sidebar-foreground/70">{text}</p>
    ) : null;

  return (
    <div
      className={`flex min-h-screen bg-background text-foreground ${tone === "dark" ? "dark" : ""}`}
    >
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col bg-sidebar py-3 text-sidebar-foreground transition-[width] duration-200 lg:flex ${wide ? "w-60" : "w-[4.75rem]"}`}
      >
        <div className={`flex items-center gap-2.5 px-3 ${wide ? "" : "flex-col"}`}>
          <img src={logo} alt="XTSY POS" width={36} height={36} className="rounded-[10px]" />
          {wide ? (
            <span className="font-brand flex-1 truncate text-[17px] text-sidebar-foreground">
              {appName.short}
            </span>
          ) : null}
          <button
            type="button"
            onClick={toggleWide}
            aria-label={wide ? "Collapse menu" : "Expand menu"}
            aria-expanded={wide}
            className="grid size-8 place-items-center rounded-lg text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            {wide ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
          </button>
        </div>
        <nav
          className="no-scrollbar mt-4 flex w-full flex-col gap-0.5 overflow-y-auto px-2"
          aria-label="Main"
        >
          {hostelNav.length ? sideHeading(tm(restaurantName || "Restaurant")) : null}
          {nav.map(sideItem)}
        </nav>
        {hostelNav.length ? (
          <nav className="mx-2 mt-2 flex flex-col gap-0.5 border-t border-sidebar-foreground/20 pt-2" aria-label={hostel}>
            {wide ? (
              sideHeading(hostel)
            ) : (
              <p className="text-center text-[10px] font-semibold text-sidebar-foreground/70" title={hostel}>
                Hostel
              </p>
            )}
            {hostelNav.map(sideItem)}
          </nav>
        ) : null}
        {otherApps.length ? (
          <div className="mt-auto flex flex-col gap-0.5 px-2 pt-2">
            {otherApps.map((a) => (
              <a
                key={a}
                href={appLink(a)}
                title={wide ? undefined : `Open ${appInfo(a).name}`}
                className={`flex items-center rounded-[10px] text-sidebar-foreground/55 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground ${wide ? "gap-3 px-3 py-2 text-xs" : "flex-col gap-1 px-1 py-2 text-[10px]"}`}
              >
                <ArrowRightLeft className={wide ? "size-4 shrink-0" : "size-[1.1rem]"} />
                <span className="truncate">
                  {wide
                    ? `Open ${appInfo(a).short}`
                    : ({ manager: "Manager", pos: "Billdesk", waiter: "Waiter" } as const)[a]}
                </span>
              </a>
            ))}
          </div>
        ) : null}
        <div
          className={`${otherApps.length ? "" : "mt-auto "}px-3 pt-2 text-[10px] leading-tight text-sidebar-foreground/40`}
        >
          {wide ? `${appName.name} · works offline` : "XTSY™"}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="dark glass-dark sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border/70 text-foreground px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={logo}
              alt=""
              width={28}
              height={28}
              className="hidden rounded-[8px] min-[400px]:block lg:hidden"
            />
            <div className="min-w-0">
              <div className="font-brand truncate text-[16px] leading-tight text-foreground min-[400px]:text-[17px] sm:text-[19px]">
                {inHostel ? hostel : tm(restaurantName || "XTSY POS")}
              </div>
              <div className="truncate text-[10.5px] font-semibold uppercase tracking-[0.08em] text-primary sm:tracking-[0.14em]">
                {inHostel ? "Front Desk" : APPS[app].name}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {backgroundReady ? <Suspense fallback={null}><OutletSwitcher /></Suspense> : null}
            <span className="inline-flex min-w-10 justify-center">{backgroundReady && app !== "manager" ? <Suspense fallback={null}><GuestOrdersButton /></Suspense> : null}</span>
            {backgroundReady ? <Suspense fallback={null}><AdminAlerts /></Suspense> : null}
            <AdminCodeButton />
            {backgroundReady ? <Suspense fallback={null}><InstallButton /></Suspense> : null}
            <SyncChip />
            {backgroundReady ? <AppUpdateWatcher /> : null}
          </div>
        </header>
        {/* Phones and tablets: the restaurant and the hostel are two places, never one list. */}
        {hostelNav.length ? (
          <nav
            aria-label="Restaurant or hostel"
            className={`flex gap-1 border-b border-border bg-card p-1.5 lg:hidden ${inHostel ? "sticky top-[calc(max(0.625rem,env(safe-area-inset-top))+2.9rem)] z-[19]" : ""}`}
          >
            {[
              { to: home, label: tm(restaurantName || "Restaurant"), on: !inHostel },
              { to: hostelNav[0]!.to, label: hostel, on: inHostel },
            ].map((p) => (
              <Link
                key={p.to}
                to={silent(p.to)}
                aria-current={p.on ? "true" : undefined}
                className={`grid min-h-11 flex-1 place-items-center rounded-lg px-2 text-center text-[13px] font-semibold leading-tight ${p.on ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground"}`}
              >
                {p.label}
              </Link>
            ))}
          </nav>
        ) : null}
        {backgroundReady && user?.restaurantId && app === "pos" && !isSupportSession() && !isLovablePreview() && !isTestBrowser() ? (
          <CounterSetupPrompt key={user.restaurantId} restaurantId={user.restaurantId} />
        ) : null}
        {planNotice && plan ? (
          <a
            href={whatsappLink(
              `Hi XTSY, please renew the ${plan.planName} plan for ${restaurantName || "our restaurant"}.`,
            )}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 border-b border-gold/40 bg-gold/15 px-4 py-2 text-sm font-medium text-warning lg:px-6"
          >
            <AlertTriangle className="size-4 shrink-0" />
            {subscriptionText(plan)}. Tap to renew with XTSY on WhatsApp.
          </a>
        ) : null}
        {needsDetails && !needsRestaurant && !inHostel ? (
          <Link
            to="/setup/{-$sub}"
            className="flex items-center gap-2 border-b border-gold/40 bg-gold/15 px-4 py-2 text-sm font-medium text-warning lg:px-6"
          >
            <AlertTriangle className="size-4 shrink-0" />
            Finish setting up: add your GSTIN, menu, tables and staff so bills carry your details.
          </Link>
        ) : null}
        <main className={`min-w-0 flex-1 lg:pb-0 ${inHostel ? "pb-[env(safe-area-inset-bottom)]" : "pb-[calc(5.5rem+env(safe-area-inset-bottom))]"}`}>
          {backgroundReady ? <Suspense fallback={null}><SyncConflictAlert /></Suspense> : null}
          {needsRestaurant ? (
            <NotLinked />
          ) : blocked ? (
            <div className="mx-auto max-w-md p-8 text-center">
              {current && notInPlan(current.to) && SCREEN_FEATURE[current.to] === "kds" ? (
                <>
                  <p className="font-semibold">
                    The kitchen screen isn't switched on for this restaurant
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {isAdmin(user)
                      ? "It isn't sold with a plan — ask XTSY to switch it on and it appears here."
                      : "Ask the admin to have XTSY switch it on."}
                  </p>
                </>
              ) : current && notInPlan(current.to) ? (
                <>
                  <p className="font-semibold">
                    {current.label} isn't part of the {plan?.planName ?? "current"} plan
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {isAdmin(user)
                      ? "See Settings → Plan & subscription, or contact XTSY to upgrade."
                      : "Ask the admin if you need it."}
                  </p>
                </>
              ) : current?.to === "/marketing" && marketing.denied === "terminal" ? (
                <>
                  <p className="font-semibold">Marketing isn't enabled on this terminal</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    It's an admin tool that opens only on terminals the admin switches on in
                    Settings → Terminals → Marketing.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold">This screen isn't part of {appName.name}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {app === "manager"
                      ? "Open tables and printing from POS Billdesk."
                      : "Ask the admin if you need it."}
                  </p>
                </>
              )}
              <Link
                to={silent(home)}
                className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                Go to {NAV.find((n) => n.to === home)?.label}
              </Link>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {inHostel ? null : <nav
        className="dark glass-dark no-scrollbar fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-border/70 pb-[env(safe-area-inset-bottom)] text-foreground lg:hidden"
        aria-label="Main"
      >
        {nav.map(({ to, label, icon: Icon }) => {
          const active = current?.to === to || (to === "/tables" && pathname === "/");
          return (
            <Link
              key={to}
              to={silent(to)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-14 min-w-[3.1rem] flex-[1_0_auto] flex-col items-center justify-center gap-0.5 px-1 text-[10.5px] font-semibold tracking-tight ${active ? "text-primary" : "text-muted-foreground"}`}
            >
              {active ? (
                <span
                  className="absolute inset-x-4 top-0 h-[2px] rounded-b bg-primary"
                  aria-hidden="true"
                />
              ) : null}
              <Icon className="size-5" />
              <span className="whitespace-nowrap px-0.5">{label}</span>{/* full label, never cut ("Dashboard", 10 Dec 2026) */}
            </Link>
          );
        })}
      </nav>}
    </div>
  );
}
