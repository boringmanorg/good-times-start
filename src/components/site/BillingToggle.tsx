import type { Billing } from "@/lib/plans";
import { cn } from "@/lib/utils";

/** Monthly / Yearly switch for the website's plans. Only yearly carries the 2-months-free offer. */
export function BillingToggle({ value, onChange, dark }: { value: Billing; onChange: (b: Billing) => void; dark?: boolean }) {
  const opts: { v: Billing; label: string; note?: string }[] = [{ v: "monthly", label: "Monthly" }, { v: "yearly", label: "Yearly", note: "2 months free" }];
  return (
    <div role="radiogroup" aria-label="Billing" className={cn("inline-flex rounded-full p-1 text-sm font-bold", dark ? "bg-[#F7F1E3]/10 ring-1 ring-[#F7F1E3]/20" : "bg-white ring-1 ring-[#14151F]/15")}>
      {opts.map((o) => {
        const on = o.v === value;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.v)}
            className={cn("flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors",
              on ? (dark ? "bg-[#F7F1E3] text-[#14151F]" : "bg-[#14151F] text-white") : dark ? "text-[#F7F1E3]/80 hover:text-[#F7F1E3]" : "text-[#14151F]/70 hover:text-[#14151F]")}>
            {o.label}
            {o.note ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-extrabold", on ? "bg-[#A12444] text-white" : dark ? "bg-[#14151F] text-[#D8AE55]" : "bg-[#A12444]/10 text-[#A12444]")}>{o.note}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
