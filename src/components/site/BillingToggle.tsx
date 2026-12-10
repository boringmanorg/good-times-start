import type { Billing } from "@/lib/plans";
import { cn } from "@/lib/utils";

/** Monthly / Yearly switch for the website's plans. Only yearly carries the 2-months-free offer. */
export function BillingToggle({ value, onChange, dark }: { value: Billing; onChange: (b: Billing) => void; dark?: boolean }) {
  const opts: { v: Billing; label: string; note?: string }[] = [{ v: "monthly", label: "Monthly" }, { v: "yearly", label: "Yearly", note: "2 months free" }];
  return (
    <div role="radiogroup" aria-label="Billing" className={cn("inline-flex rounded-full p-1 text-sm font-bold", dark ? "bg-[#FAF7F2]/10 ring-1 ring-[#FAF7F2]/20" : "bg-white ring-1 ring-[#1F2230]/15")}>
      {opts.map((o) => {
        const on = o.v === value;
        return (
          <button key={o.v} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.v)}
            className={cn("flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-colors",
              on ? (dark ? "bg-[#FAF7F2] text-[#1F2230]" : "bg-[#1F2230] text-white") : dark ? "text-[#FAF7F2]/80 hover:text-[#FAF7F2]" : "text-[#1F2230]/70 hover:text-[#1F2230]")}>
            {o.label}
            {o.note ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-extrabold", on ? "bg-[#A12444] text-white" : dark ? "bg-[#E8B4C0]/20 text-[#E8B4C0]" : "bg-[#A12444]/10 text-[#A12444]")}>{o.note}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
