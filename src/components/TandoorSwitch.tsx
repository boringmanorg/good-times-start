import { useState } from "react";
import { ChefHat, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useRestaurantSettings } from "@/lib/use-settings";
import { closeTandoor, openTandoor } from "@/lib/tandoor-actions";
import { closedDishes, needsTandoor, tandoorCandidates } from "@/lib/tandoor-logic";
import type { MenuItem } from "@/lib/types";

const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dishes = (n: number) => `${n} ${n === 1 ? "dish" : "dishes"}`;

/** Menu page, owner and managers: the "Tandoor closed" button. Hidden for outlets with no tandoor dishes. */
export function TandoorButton({ menu, by }: { menu: MenuItem[]; by: string }) {
  const settings = useRestaurantSettings();
  const list = tandoorCandidates(menu).filter((m) => m.available);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  if (closedDishes(menu, settings).length || !list.length) return null;
  const close = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      const n = await closeTandoor(chosen, by);
      setChosen(null);
      toast.success(`Tandoor closed. ${dishes(n)} switched off.`);
    } catch { toast.error("Couldn't close the tandoor. Please try again."); } finally { setBusy(false); }
  };
  return <>
    <Button variant="outline" onClick={() => setChosen(new Set(list.filter((m) => needsTandoor(m, menu, settings.tandoorPicks)).map((m) => m.id)))}><UtensilsCrossed />Tandoor closed</Button>
    <Dialog open={!!chosen} onOpenChange={(o) => { if (!o) setChosen(null); }}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogTitle>Close the tandoor?</DialogTitle>
        <DialogDescription>Ticked dishes go off the POS, waiter phones and the QR menu until you open the tandoor again. Bills already running keep their items.</DialogDescription>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.map((m) => (
            <li key={m.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
              <Checkbox checked={chosen?.has(m.id) ?? false} onCheckedChange={(v) => setChosen((c) => { const n = new Set(c); if (v === true) n.add(m.id); else n.delete(m.id); return n; })} />
              <span className="min-w-0 flex-1">{m.name}</span><span className="text-xs text-muted-foreground">{m.category}</span>
            </label></li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Your ticks are remembered for next time.</p>
        <div className="flex gap-2">
          <Button disabled={!chosen?.size || busy} onClick={() => void close()}>Switch off {dishes(chosen?.size ?? 0)}</Button>
          <Button variant="ghost" onClick={() => setChosen(null)}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

/** Shown to everyone while the tandoor is closed; the owner or a manager can open it from here. */
export function TandoorNotice({ menu, canOpen, className = "" }: { menu: MenuItem[]; canOpen: boolean; className?: string }) {
  const settings = useRestaurantSettings();
  const [busy, setBusy] = useState(false);
  const off = closedDishes(menu, settings);
  if (!off.length || !settings.tandoorClosed) return null;
  const open = async () => {
    if (busy) return;
    setBusy(true);
    try { toast.success(`Tandoor open. ${dishes(await openTandoor())} back on.`); }
    catch { toast.error("Couldn't open the tandoor. Please try again."); } finally { setBusy(false); }
  };
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-gold/50 bg-gold/15 px-3 py-2 text-sm ${className}`}>
      <UtensilsCrossed className="size-4 shrink-0 text-warning" />
      <span className="min-w-0 flex-1"><strong className="font-semibold">Tandoor closed</strong> since {clock(settings.tandoorClosed.at)}. {dishes(off.length)} off the menu.</span>
      {canOpen ? <Button size="sm" disabled={busy} onClick={() => void open()}><ChefHat />Open tandoor</Button> : null}
    </div>
  );
}
