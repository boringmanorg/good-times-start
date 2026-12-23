import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { COUNTER_CHANGED_EVENT, loadCounterState, setCounter, type CounterState } from "@/lib/counter-print";
import { snoozeCounterPrompt, counterPromptSnoozed, NEVER, SNOOZE_MS } from "@/lib/counter-prompt";

/**
 * Asks a billing device to accept being a counter, so it can bill without internet (owner, 23 Dec
 * 2026). A bar, never a dialog: it must not block billing or hold back an app update.
 */
export function CounterSetupPrompt({ restaurantId }: { restaurantId: string }) {
  const [state, setState] = useState<CounterState | null>(null);
  const [hidden, setHidden] = useState(() => counterPromptSnoozed(restaurantId));
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!navigator.onLine || counterPromptSnoozed(restaurantId)) return;
    setHidden(false);
    void loadCounterState(restaurantId).then(setState).catch(() => { /* asked again later */ });
  }, [restaurantId]);
  useEffect(() => {
    const first = window.setTimeout(load, 3_000);
    const timer = window.setInterval(load, 10 * 60_000);
    window.addEventListener("online", load);
    window.addEventListener(COUNTER_CHANGED_EVENT, load);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.removeEventListener("online", load); window.removeEventListener(COUNTER_CHANGED_EVENT, load); };
  }, [load]);
  if (hidden || !state || state.isMain || (state.counterNo && state.main)) return null;

  const accept = async (choice: "main" | "extra") => {
    setBusy(true);
    try {
      const next = await setCounter(restaurantId, choice);
      setState(next);
      toast.success(next.isMain ? "This is now the main counter. It prints for waiters and can bill without internet." : `This is now Counter ${next.counterNo ?? ""}. It can bill without internet.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't set the counter. Check the internet.");
    } finally { setBusy(false); }
  };
  const later = (ms: number) => { snoozeCounterPrompt(restaurantId, ms); setHidden(true); };

  return (
    <section aria-label="Set up this counter" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-primary/30 bg-primary-tint/40 px-4 py-2 text-sm lg:px-6">
      <Store className="size-4 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 basis-64">
        {state.main
          ? <><strong>Bill on this device without internet?</strong> {state.main} is the main counter. Add this one as an extra counter.</>
          : <><strong>No main counter is set.</strong> Until one is, waiters' prints don't come out and {state.counterNo ? "POS numbers stop" : "billing stops"} when the internet drops.</>}
      </p>
      <div className="flex flex-wrap gap-2">
        {!state.main ? <Button size="sm" disabled={busy} onClick={() => void accept("main")}>Make this the main counter</Button> : null}
        {!state.counterNo ? <Button size="sm" variant={state.main ? "default" : "outline"} disabled={busy} onClick={() => void accept("extra")}>Extra counter</Button> : null}
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => later(SNOOZE_MS)}>Not now</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => later(NEVER)}>Not a counter</Button>
      </div>
    </section>
  );
}
