import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { KeyRound, LogOut, MonitorSmartphone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { signOutStaff } from "@/lib/staff-session";
import { appInfo, DEVICE_LABELS, type AppKind, type DeviceKind } from "@/lib/staff-login-logic";
import { useStaff } from "@/lib/staff";
import { approveThisTerminal, rememberTerminalName, touchTerminal } from "@/lib/terminal-actions";
import logo from "@/assets/logo.png";
import { signInPath } from "@/lib/login-doors";
import { silent } from "@/lib/silent-route";

/*
 * A device seen for the first time waits for the admin. Two ways through:
 *  - the admin is here: they name the terminal and type the 30-second admin code (POS Manager →
 *    key button), checked in the cloud;
 *  - the admin is elsewhere: they approve it from POS Manager → Settings → Terminals, and this
 *    screen notices within a few seconds.
 */

const suggested = (app: AppKind) =>
  app === "pos" ? "Counter" : app === "waiter" ? "Waiter tablet" : "Manager phone";

export function TerminalWaiting({
  restaurantId,
  app,
  device,
}: {
  restaurantId: string;
  app: AppKind;
  device: DeviceKind;
}) {
  const { user } = useStaff();
  // Only the owner may approve a terminal for their own login. Managers approve other devices.
  const owner = user?.role === "owner";
  const manager = user?.role === "manager";
  const [name, setName] = useState(suggested(app));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Remote approval: check in every 8 seconds; the status store moves this screen on by itself.
  useEffect(() => {
    const timer = window.setInterval(() => void touchTerminal(restaurantId, app, device), 8_000);
    return () => window.clearInterval(timer);
  }, [restaurantId, app, device]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage("");
    if (name.trim().length < 2) {
      setMessage("Give this terminal a name, e.g. Counter 2.");
      return;
    }
    if (manager) {
      setMessage("The owner must approve this terminal for a manager login. Ask them to approve it in POS Manager → Settings → Terminals.");
      return;
    }
    if (!owner && !/^\d{6}$/.test(code.replace(/\D/g, ""))) {
      setMessage("Type the 6-digit admin code.");
      return;
    }
    setBusy(true);
    try {
      const status = await approveThisTerminal(restaurantId, name, code);
      toast.success(
        status === "active"
          ? `${name.trim()} is approved and ready.`
          : "Approved, but the plan has no free place for this app. The admin can release an old device.",
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn't approve. Check the internet.");
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOutStaff();
    await navigate({ to: signInPath(), replace: true });
  };

  return (
    <main className="grid min-h-screen place-items-center bg-background p-4">
      <form
        onSubmit={(e) => void submit(e)}
        className="w-full max-w-md rounded-2xl border border-border bg-card p-6"
      >
        <div className="flex items-center gap-3">
          <img src={logo} alt="" width={36} height={36} className="rounded-[10px]" />
          <div>
            <p className="font-brand text-2xl leading-none">New terminal</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
              {appInfo(app).name} · {DEVICE_LABELS[device]}
            </p>
          </div>
        </div>
        <p className="mt-5 flex gap-2 rounded-xl bg-primary-tint/50 p-3 text-sm">
          <MonitorSmartphone className="mt-0.5 size-4 shrink-0 text-primary" />
          {owner
            ? "Name this terminal so you can tell your devices apart in Settings, alerts and the audit log. As the owner you can approve your own terminal."
            : manager
              ? "For a manager login, the owner must approve this terminal from POS Manager → Settings → Terminals. This screen moves on after approval."
              : "This device is new, so the admin approves it before it can be used. Name it, then ask the admin for the 30-second admin code (POS Manager → key button at the top)."}
        </p>
        <label className="mt-5 block text-sm font-medium">
          Terminal name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            required
            className="mt-1 w-full rounded-xl border border-input bg-background px-3.5 py-3 text-base"
          />
        </label>
        {owner || manager ? null : (
          <label className="mt-3 block text-sm font-medium">
            <KeyRound className="mr-1 inline size-3.5" />
            Admin code
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="6 digits"
              className="mt-1 w-full rounded-xl border border-input bg-background px-3.5 py-3 font-mono text-xl tracking-[0.4em]"
            />
          </label>
        )}
        {message ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {message}
          </p>
        ) : null}
        <Button type="submit" className="mt-5 h-11 w-full" disabled={busy || manager}>
          {manager
            ? "Waiting for the owner"
            : busy
              ? owner
                ? "Saving…"
                : "Approving…"
              : owner
                ? "Name and start using it"
                : "Approve this terminal"}
        </Button>
        {owner ? null : (
          <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <RefreshCw className="size-3 animate-spin [animation-duration:3s]" />
            Or the admin can approve it from POS Manager → Settings → Terminals; this screen moves
            on by itself.
          </p>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="mx-auto mt-4 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <LogOut className="size-4" />
          Sign in with another login
        </button>
      </form>
    </main>
  );
}
