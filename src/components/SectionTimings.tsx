import { useState } from "react";
import { Clock, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { MAX_WINDOWS } from "@/lib/ordering-hours";
import { setSectionHours, setSectionsOpen } from "@/lib/section-actions";
import { sectionState, windowsProblem, windowsText, type SectionWindow } from "@/lib/section-hours";
import { useMinute } from "@/lib/use-minute";
import { useRestaurantSettings } from "@/lib/use-settings";
import { cn } from "@/lib/utils";

const failed = () => toast.error("That wasn't saved. Please try again.");

/** Open/closed switch for one section, with what happens next. Owner and managers. */
export function SectionSwitch({ category, by }: { category: string; by: string }) {
  const settings = useRestaurantSettings();
  const s = sectionState(category, settings, useMinute());
  return (
    <span className="flex shrink-0 items-center gap-2 text-xs font-medium">
      <span className={s.open ? "text-success" : "text-destructive"}>{s.open ? "Open" : s.note === "Closed" ? "Closed" : `Closed · ${s.note}`}</span>
      <Switch aria-label={`${category} open`} checked={s.open} onCheckedChange={(v) => void setSectionsOpen([category], v, by).catch(failed)} />
    </span>
  );
}

/** Menu page: every section with its switch and its timings. */
export function SectionTimings({ categories, by }: { categories: string[]; by: string }) {
  const settings = useRestaurantSettings();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<{ category: string; windows: SectionWindow[]; also: Set<string> } | null>(null);
  if (!categories.length) return null;
  const problem = edit ? windowsProblem(edit.windows) : null;
  const setWindow = (i: number, patch: Partial<SectionWindow>) => setEdit((e) => e && { ...e, windows: e.windows.map((w, j) => (j === i ? { ...w, ...patch } : w)) });
  const save = async () => {
    if (!edit || problem) return;
    const targets = [edit.category, ...edit.also];
    try { await setSectionHours(targets, edit.windows); setEdit(null); toast.success(`Timings saved for ${targets.length === 1 ? edit.category : `${targets.length} sections`}.`); } catch { failed(); }
  };
  const field = "h-10 rounded-lg border border-input bg-card px-2 text-sm";
  return <>
    <Button variant="outline" onClick={() => { setEdit(null); setOpen(true); }}><Clock />Section timings</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        {edit ? <>
          <DialogTitle>{edit.category}</DialogTitle>
          <DialogDescription>Opens and closes by itself at these times, every day. Set the closing time to your last order.</DialogDescription>
          <div className="space-y-2">
            {edit.windows.map((w, i) => (
              <div key={i} className="flex items-center gap-2">
                <input type="time" aria-label={`Timing ${i + 1} opens`} value={w.from} onChange={(e) => setWindow(i, { from: e.target.value })} className={field} />
                <span className="text-sm text-muted-foreground">to</span>
                <input type="time" aria-label={`Timing ${i + 1} closes`} value={w.to} onChange={(e) => setWindow(i, { to: e.target.value })} className={field} />
                <Button size="icon" variant="ghost" aria-label={`Remove timing ${i + 1}`} onClick={() => setEdit({ ...edit, windows: edit.windows.filter((_, j) => j !== i) })}><X /></Button>
              </div>
            ))}
            {!edit.windows.length ? <p className="text-sm text-muted-foreground">No timings: always open, until you close it by hand.</p> : null}
            {edit.windows.length < MAX_WINDOWS ? <Button size="sm" variant="outline" onClick={() => setEdit({ ...edit, windows: [...edit.windows, { from: "16:30", to: "22:30" }] })}><Plus />Add a timing</Button> : null}
            {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
          </div>
          <div>
            <p className="mb-1 text-sm font-semibold">Use the same timings for</p>
            <div className="grid max-h-52 gap-x-4 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
              {categories.filter((c) => c !== edit.category).map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 px-1 py-1.5 text-sm">
                  <Checkbox checked={edit.also.has(c)} onCheckedChange={(v) => { const also = new Set(edit.also); if (v === true) also.add(c); else also.delete(c); setEdit({ ...edit, also }); }} />{c}
                </label>
              ))}
            </div>
          </div>
          <div className="flex gap-2"><Button disabled={!!problem} onClick={() => void save()}>Save timings</Button><Button variant="ghost" onClick={() => setEdit(null)}>Back</Button></div>
        </> : <>
          <DialogTitle>Section timings</DialogTitle>
          <DialogDescription>Closed sections can't be ordered on the QR menu or waiter phones. If you switch one by hand, its timings take over again at its next opening time.</DialogDescription>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {categories.map((c) => (
              <li key={c} className="px-3 py-2.5">
                <div className="flex items-center gap-3"><span className="min-w-0 flex-1 truncate text-sm font-semibold">{c}</span><SectionSwitch category={c} by={by} /></div>
                <button type="button" onClick={() => setEdit({ category: c, windows: settings.sectionHours?.[c] ?? [], also: new Set() })} className={cn("mt-0.5 py-1 text-xs font-medium text-primary underline underline-offset-2")}>
                  {settings.sectionHours?.[c]?.length ? `${windowsText(settings.sectionHours[c])} · Change` : "No timings · Set timings"}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void setSectionsOpen(categories, false, by).catch(failed)}>Close all</Button>
            <Button variant="outline" onClick={() => void setSectionsOpen(categories, true, by).catch(failed)}>Open all</Button>
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
