import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase-app";
import { askPin } from "@/lib/pin-gate";
import { useStaff, isAdmin } from "@/lib/staff";
import { isOrderPayload } from "@/lib/sync-core";
import { Button } from "./ui/button";
import { Receipt } from "./Receipt";
import { BillPrintButton } from "./BillPrintButton";
import type { Order } from "@/lib/types";

/** An approved receipt stays only in this panel, never in IndexedDB or report caches. */
export function ReceiptLookup() {
  const { user } = useStaff();
  const [billNo, setBillNo] = useState("");
  const [receipt, setReceipt] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(() => { generation.current++; setReceipt(null); return () => { generation.current++; }; }, [user?.id, user?.restaurantId]);
  useEffect(() => {
    if (!receipt) return;
    const timer = window.setTimeout(() => setReceipt(null), 14 * 60_000);
    return () => window.clearTimeout(timer);
  }, [receipt]);
  const open = async () => {
    if (busy || !user?.restaurantId) return;
    setReceipt(null); setError("");
    if (!navigator.onLine) { setError("Other receipts need an online admin approval. Your own recent receipts and billing still work offline."); return; }
    setBusy(true);
    const requestGeneration = ++generation.current;
    try {
      let opened: Order | null = null;
      const read = async (code: string) => {
        const { data, error: failed } = await supabase.rpc("open_receipt_with_code" as never, { _restaurant: user.restaurantId, _bill_no: billNo.trim(), _code: code } as never);
        if (failed) throw new Error("Receipt unavailable. Check the exact bill number and connection with the admin.");
        if (data === null) return false;
        if (!isOrderPayload(data)) throw new Error("The receipt could not be opened safely.");
        opened = data; return true;
      };
      const permitted = isAdmin(user) ? await read("") : await askPin(`Open receipt ${billNo.trim()}`, read);
      if (permitted && requestGeneration === generation.current) setReceipt(opened);
    } catch (e) { setError(e instanceof Error ? e.message : "Receipt could not be opened."); }
    finally { setBusy(false); }
  };
  return <section aria-label="Approved receipt lookup" className="rounded-lg border border-border p-3">
    <p className="text-sm font-semibold">Open another receipt</p>
    <p className="mt-1 text-xs text-muted-foreground">Enter the exact bill number. Other staff receipts and older receipts need online admin approval, one receipt at a time.</p>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 text-xs">Exact bill number<input value={billNo} onChange={(e) => { generation.current++; setBillNo(e.target.value); setReceipt(null); }} maxLength={80} className="mt-1 block w-full rounded-md border border-input bg-card p-2 text-sm" /></label>
      <Button size="sm" disabled={busy || billNo.trim().length < 3} onClick={() => void open()}>Open with admin approval</Button>
    </div>
    {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
    {receipt ? <div className="mt-3">
      <div className="mb-2 flex items-center justify-between gap-2"><span className="text-sm font-semibold">Approved receipt · {receipt.billNo}</span><div className="flex gap-2"><BillPrintButton order={receipt} /><Button size="sm" variant="ghost" onClick={() => setReceipt(null)}>Close approved receipt</Button></div></div>
      <div className="max-h-48 overflow-y-auto"><Receipt order={receipt} /></div>
    </div> : null}
  </section>;
}