import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { DEMOS } from "@/lib/site-content";
import { cn } from "@/lib/utils";
import { DemoVideo } from "./DemoVideo";

/** The demo films: pick your kind of outlet on the left (a row of chips on phones), watch it on the right. */
export function DemoTheatre({ start = DEMOS[0]!.id }: { start?: string }) {
  const [active, setActive] = useState(start);
  const demo = DEMOS.find((d) => d.id === active) ?? DEMOS[0]!;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[19rem_1fr] lg:gap-10">
      <div role="group" aria-label="Choose your kind of outlet" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:block lg:space-y-1 lg:overflow-visible lg:px-0">
        {DEMOS.map((d) => {
          const on = d.id === active;
          return (
            <button key={d.id} type="button" aria-pressed={on} onClick={() => setActive(d.id)}
              className={cn("shrink-0 rounded-full border px-4 py-2 text-left text-sm font-bold lg:block lg:w-full lg:rounded-none lg:border-0 lg:border-l-2 lg:px-4 lg:py-3",
                on ? "border-primary bg-primary text-primary-foreground lg:bg-white lg:text-foreground" : "border-[#14151F]/15 text-muted-foreground hover:text-foreground lg:border-[#14151F]/10")}>
              <span className="block">{d.title}</span>
              <span className={cn("hidden text-xs font-semibold lg:block", on ? "text-primary" : "text-muted-foreground")}>{d.app}</span>
              {on ? <span className="mt-2 hidden text-sm font-normal leading-relaxed text-muted-foreground lg:block">{d.text}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="rounded-3xl bg-[#14151F] p-3 sm:p-6">
        <DemoVideo key={demo.id} id={demo.id} title={demo.title} />
        <p className="mt-4 text-sm text-[#F7F1E3]/75 lg:hidden"><span className="font-bold text-[#F7F1E3]">{demo.app}.</span> {demo.text}</p>
        {demo.path ? <a href={demo.path} className="mt-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-extrabold text-[#F7F1E3] underline underline-offset-4">More for {demo.title.charAt(0).toLowerCase() + demo.title.slice(1)}<ArrowRight className="size-4" /></a> : null}
      </div>
    </div>
  );
}
