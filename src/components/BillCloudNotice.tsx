import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { WifiOff } from "lucide-react";
import { getDb } from "@/lib/db";
import { parseConflicts } from "@/lib/record-versions";
import { billCloudState, parseHeldReasons } from "@/lib/bill-cloud-state";

/** On a running bill: a red line when this bill hasn't reached the cloud (refused, conflicted or stuck). */
export function BillCloudNotice({ uid }: { uid: string | undefined }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const data = useLiveQuery(async () => {
    if (!uid) return null;
    const db = getDb();
    const [held, reasons, conflicts, outbox] = await Promise.all([
      db.meta.get("heldRecords"), db.meta.get("heldReasons"), db.meta.get("syncConflicts"), db.outbox.get(`order:${uid}`),
    ]);
    let heldList: unknown = [];
    try { heldList = typeof held?.value === "string" ? JSON.parse(held.value) : []; } catch { heldList = []; }
    return { held: heldList, reasons: parseHeldReasons(reasons?.value), conflictKeys: parseConflicts(conflicts?.value).map((c) => c.key), outboxAt: outbox?.at as number | undefined };
  }, [uid], null);
  if (!data) return null;
  const state = billCloudState({ uid, ...data, online: typeof navigator === "undefined" || navigator.onLine, now });
  if (!state) return null;
  return (
    <p role="alert" className="mb-2 flex items-start gap-1.5 rounded-lg bg-destructive/10 px-2 py-1.5 text-[11px] font-semibold text-destructive">
      <WifiOff className="mt-0.5 size-3.5 shrink-0" /><span>{state.text}</span>
    </p>
  );
}
