import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { groupHeldBills, heldBillLine, type HeldBill } from "@/lib/held-bills";

/**
 * Bills a counter couldn't upload because the cloud refused them for that login. Accepting puts
 * the bill on this admin device and uploads it under the admin's login, so every terminal gets it.
 */
export function HeldBillsPanel({ rows, restaurantId, onDone }: { rows: HeldBill[]; restaurantId: string; onDone: () => void }) {
  const [busy, setBusy] = useState("");
  const groups = groupHeldBills(rows);
  if (!groups.length) return <p className="py-6 text-center text-sm text-muted-foreground">No bills are held back.</p>;
  const accept = async (key: string) => {
    const g = groups.find((x) => x.key === key);
    if (!g) return;
    setBusy(key);
    try {
      const { adoptHeldRecords } = await import("@/lib/cloud-sync");
      await adoptHeldRecords(restaurantId, [...(g.order ? [g.order] : []), ...g.tickets]);
      toast.success(`${heldBillLine(g)}: now on every terminal`);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't accept this bill. Check the internet and try again.");
    } finally {
      setBusy("");
    }
  };
  return (
    <ul className="space-y-2">
      {groups.map((g) => {
        const reason = (g.order ?? g.tickets[0])?.reason;
        const from = (g.order ?? g.tickets[0])?.sent_by_name;
        return (
          <li key={g.key} className="rounded-xl border border-gold/50 bg-gold/10 p-3">
            <p className="text-sm font-semibold">{heldBillLine(g)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              From {from || "a counter"}. Only that counter has it: the cloud refused it for that login.
            </p>
            {reason ? <p className="mt-1 flex items-start gap-1 text-xs text-warning"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{reason}</p> : null}
            <Button size="sm" className="mt-2" disabled={!!busy} onClick={() => void accept(g.key)}>
              {busy === g.key ? "Accepting…" : "Accept bill"}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
