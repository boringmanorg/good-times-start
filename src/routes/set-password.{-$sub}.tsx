import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LINK_DEAD, readPasswordLink } from "@/lib/password-link-logic";
import { passwordLinkInfoFn, usePasswordLinkFn } from "@/lib/password-link.functions";
import { passwordProblem } from "@/lib/staff-login-logic";
import { SILENT_PARAMS } from "@/lib/silent-route";
import logo from "@/assets/logo.png";

/**
 * Where a one-time password link opens (password-link-logic.ts). The person sets their own
 * password; the link works once and expires. Nobody is signed in here.
 */
export const Route = createFileRoute("/set-password/{-$sub}")({
  params: SILENT_PARAMS,
  head: () => ({ meta: [{ title: "Set your password · XTSY POS" }, { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" }] }),
  component: SetPasswordPage,
});

const inputClass = "mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function SetPasswordPage() {
  const info = useServerFn(passwordLinkInfoFn);
  const save = useServerFn(usePasswordLinkFn);
  const [link, setLink] = useState<{ userId: string; secret: string } | null>(null);
  const [state, setState] = useState<"checking" | "ready" | "dead" | "done">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const found = readPasswordLink(window.location.hash);
    if (!found) { setState("dead"); return; }
    setLink(found);
    info({ data: found }).then((r) => { setEmail(r.email); setState("ready"); }).catch(() => setState("dead"));
  }, [info]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!link) return;
    const problem = passwordProblem(password) ?? (password !== again ? "The two passwords don't match." : null);
    if (problem) { setMessage(problem); return; }
    setBusy(true); setMessage("");
    try {
      await save({ data: { ...link, password } });
      window.history.replaceState(null, "", window.location.pathname); // the spent link leaves the address bar
      setState("done");
    } catch (err) {
      const text = err instanceof Error ? err.message : "";
      if (text === LINK_DEAD) setState("dead"); else setMessage(text && text.length < 120 ? text : "Couldn't save the password. Check the internet and try again.");
    } finally { setBusy(false); }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-background p-4">
      <form onSubmit={(e) => void submit(e)} className="w-full max-w-sm rounded-2xl border border-border bg-card p-6">
        <div className="flex items-center gap-3">
          <img src={logo} alt="" width={36} height={36} className="rounded-[10px]" />
          <div><p className="font-brand text-2xl leading-none">XTSY POS</p><p className="text-[11px] font-semibold text-primary">POS by XTSY</p></div>
        </div>
        <h1 className="mt-6 flex items-center gap-2 text-xl font-semibold"><KeyRound className="size-5" />Set your password</h1>
        {state === "checking" ? <p className="mt-3 text-sm text-muted-foreground">Checking the link…</p> : null}
        {state === "dead" ? <p role="alert" className="mt-3 text-sm text-destructive">{LINK_DEAD}</p> : null}
        {state === "done" ? <>
          <p role="status" className="mt-3 text-sm text-success">Password saved for {email}. This link no longer works.</p>
          <Button asChild className="mt-5 h-11 w-full"><a href="/restaurantpos">Go to sign in</a></Button>
        </> : null}
        {state === "ready" ? <>
          <p className="mt-2 text-sm text-muted-foreground">For <span className="font-mono text-foreground">{email}</span>. This link works once.</p>
          <label className="mt-4 block text-sm font-medium">New password
            <input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </label>
          <label className="mt-3 block text-sm font-medium">Type it again
            <input type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />
          </label>
          <p className="mt-2 text-xs text-muted-foreground">At least 8 characters, letters mixed with numbers or symbols.</p>
          {message ? <p role="alert" className="mt-3 text-sm text-destructive">{message}</p> : null}
          <Button type="submit" className="mt-5 h-11 w-full" disabled={busy}>{busy ? "Saving…" : "Save password"}</Button>
        </> : null}
      </form>
    </main>
  );
}
