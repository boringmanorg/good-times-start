import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { businessDayKey } from "@/lib/business-day";
import { closingReport, closingText } from "@/lib/closing-report";
import { getSettings, saveSettings } from "@/lib/db";
import { AMEND_WINDOW_MS } from "@/lib/bill-amend-logic";
import { waLink, waNumber } from "@/lib/marketing-logic";
import { reportOrders } from "@/lib/report-orders";
import type { Range } from "@/lib/report-logic";
import { useRestaurantSettings } from "@/lib/use-settings";
import type { Order } from "@/lib/types";

/** Send one day's closing report on WhatsApp. Mount only where sales reports are already allowed. */
export function ClosingReport({ orders, range, admin }: { orders: Order[]; range: Range; admin: boolean }) {
  const settings = useRestaurantSettings();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  // A bill settled the day before can be corrected today: the admin's own device has those too.
  const earlier = useLiveQuery(async () => (admin && open ? reportOrders({ from: range.from - AMEND_WINDOW_MS, to: range.from }) : []), [admin, open, range.from], [] as Order[]);
  const oneDay = businessDayKey(range.from) === businessDayKey(range.to);
  const now = Date.now();
  const live = now >= range.from && now <= range.to;
  const text = useMemo(() => closingText(closingReport([...earlier, ...orders], range), {
    restaurant: settings.name, now, live,
    day: new Date(range.from).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the time shown is when the report was opened
  }), [earlier, orders, range.from, range.to, settings.name, live, open]);
  if (!oneDay) return null;
  const phone = typed ?? settings.closingReportPhone ?? "";
  const number = waNumber(phone);
  const send = () => {
    // Open WhatsApp straight from the tap (browsers block it later), then save the number.
    window.open(waLink(phone, text), "_blank", "noopener");
    if (admin && typed !== null && number && number !== waNumber(settings.closingReportPhone)) {
      void getSettings().then((s) => saveSettings({ ...s, closingReportPhone: number })).catch(() => toast.error("The number wasn't saved."));
    }
    setOpen(false);
  };
  return <>
    <Button variant="outline" onClick={() => { setTyped(null); setOpen(true); }}><MessageCircle />Closing report on WhatsApp</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogTitle>Closing report</DialogTitle>
        <DialogDescription>WhatsApp opens with this message ready. Tap send there.</DialogDescription>
        <pre className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-secondary/70 p-3 font-sans text-sm">{text}</pre>
        {admin ? (
          <label className="text-sm font-medium">Send to (WhatsApp number)
            <input value={phone} onChange={(e) => setTyped(e.target.value)} inputMode="tel" placeholder="10-digit mobile number" className="mt-1 h-10 w-full rounded-lg border border-input bg-card px-3 text-sm" />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">Saved for next time, for every counter. Leave it empty to pick the chat yourself.</span>
          </label>
        ) : <p className="text-xs text-muted-foreground">{number ? `Goes to the number the admin saved, ending ${number.slice(-4)}.` : "No number saved by the admin. Pick the chat in WhatsApp."}</p>}
        {phone.trim() && !number ? <p role="alert" className="text-sm text-destructive">Check the number: it needs 10 digits.</p> : null}
        <Button disabled={!!phone.trim() && !number} onClick={send}><MessageCircle />Open WhatsApp</Button>
      </DialogContent>
    </Dialog>
  </>;
}
