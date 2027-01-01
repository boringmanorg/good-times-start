import { tm } from "@/lib/tm";
export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="max-w-3xl divide-y divide-[#14151F]/10 border-y border-[#14151F]/10">
      {items.map((f) => (
        <details key={f.q} className="group py-4 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold"><h3 className="text-base">{tm(f.q)}</h3><span className="text-2xl leading-none text-primary transition-transform group-open:rotate-45" aria-hidden="true">+</span></summary>
          <p className="mt-2 max-w-[65ch] text-muted-foreground">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
