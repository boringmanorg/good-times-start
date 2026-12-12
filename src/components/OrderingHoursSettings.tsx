import { Clock, Plus, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { MAX_WINDOWS, SUGGESTED_WINDOWS, hoursProblem, hoursText, type OrderingHours } from "@/lib/ordering-hours";

const field = "rounded-lg border border-input bg-card px-2 py-2 text-sm disabled:bg-secondary disabled:text-muted-foreground";

/** QR ordering hours, set per outlet by its owner or manager (no XTSY step needed). */
export function OrderingHoursSettings({ value, disabled, onChange }: { value: OrderingHours | null | undefined; disabled: boolean; onChange: (next: OrderingHours) => void }) {
  const hours: OrderingHours = value ?? { on: false, windows: SUGGESTED_WINDOWS };
  const problem = hoursProblem(hours);
  const setWindow = (i: number, patch: Partial<OrderingHours["windows"][number]>) =>
    onChange({ ...hours, windows: hours.windows.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Clock className="size-4" />QR ordering hours</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Guest QR codes take orders only in these windows (India time). Outside them guests see the menu and when ordering opens. Off = always open.</p>
        </div>
        <Switch checked={hours.on} disabled={disabled} onCheckedChange={(on) => onChange({ ...hours, on, windows: hours.windows.length ? hours.windows : SUGGESTED_WINDOWS })} className="mt-0.5" />
      </div>
      {hours.on ? (
        <div className="mt-3 space-y-2">
          {hours.windows.map((w, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-2">
              <input aria-label="Window name" value={w.label} maxLength={30} disabled={disabled} placeholder="e.g. Dinner" onChange={(e) => setWindow(i, { label: e.target.value })} className={field} />
              <input aria-label={`${w.label || "Window"} opens`} type="time" value={w.from} disabled={disabled} onChange={(e) => setWindow(i, { from: e.target.value })} className={field} />
              <input aria-label={`${w.label || "Window"} closes`} type="time" value={w.to} disabled={disabled} onChange={(e) => setWindow(i, { to: e.target.value })} className={field} />
              <button type="button" aria-label={`Remove ${w.label || "window"}`} disabled={disabled || hours.windows.length <= 1} onClick={() => onChange({ ...hours, windows: hours.windows.filter((_, j) => j !== i) })} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary disabled:opacity-30"><X className="size-4" /></button>
            </div>
          ))}
          {hours.windows.length < MAX_WINDOWS ? <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange({ ...hours, windows: [...hours.windows, { label: "", from: "12:00", to: "15:00" }] })}><Plus />Add a window</Button> : null}
          {problem ? <p role="alert" className="text-xs font-semibold text-destructive">{problem}</p> : <p className="text-xs text-muted-foreground">Guests see: {hoursText(hours)}. A window can run past midnight (e.g. 18:00 to 01:00).</p>}
        </div>
      ) : null}
    </div>
  );
}
