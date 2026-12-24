import { relatedFor } from "@/lib/related-pages";
import { LANDING_EXAMPLES } from "@/lib/landing-examples";

/** Links to the rest of the website, in four plain groups. */
export function RelatedPages({ path }: { path: string }) {
  return (
    <nav aria-label="Related" className="rounded-2xl bg-white p-6 text-sm text-[#1F2230]">
      <h2 className="font-sans text-2xl font-extrabold normal-case">Keep reading</h2>
      <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {relatedFor(path).map((g) => (
          <div key={g.name}>
            <p className="font-bold">{g.name}</p>
            <ul className="mt-2 space-y-1.5">
              {g.links.map(([href, label]) => <li key={href}><a href={href} className="text-primary underline underline-offset-4">{label}</a></li>)}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** The page's worked example and how a day runs (landing-examples.ts). */
export function PageExampleBlock({ path }: { path: string }) {
  const ex = LANDING_EXAMPLES[path];
  if (!ex) return null;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-2">
      <div className="rounded-2xl bg-white p-6 text-[#1F2230]">
        <h2 className="font-sans text-2xl font-extrabold normal-case">{ex.h2}</h2>
        <p className="mt-3 leading-relaxed">{ex.intro}</p>
        <table className="mt-4 w-full text-left">
          <tbody>
            {ex.rows.map(([l, a]) => <tr key={l} className="border-t border-[#1F2230]/10"><th scope="row" className="py-2 pr-3 font-normal">{l}</th><td className="py-2 text-right tabular-nums">{a}</td></tr>)}
            <tr className="border-t-2 border-[#1F2230] font-extrabold"><th scope="row" className="py-2 pr-3">{ex.total[0]}</th><td className="py-2 text-right tabular-nums">{ex.total[1]}</td></tr>
          </tbody>
        </table>
        <p className="mt-3 text-sm text-[#1F2230]/70">{ex.note}</p>
      </div>
      <div className="rounded-2xl bg-white p-6 text-[#1F2230]">
        <h2 className="font-sans text-2xl font-extrabold normal-case">{ex.dayTitle}</h2>
        <ol className="mt-4 space-y-3">
          {ex.day.map((d, i) => <li key={d.step} className="flex gap-3 leading-relaxed"><span className="font-extrabold text-primary">{i + 1}</span><span><span className="font-bold">{d.step}.</span> {d.text}</span></li>)}
        </ol>
      </div>
    </div>
  );
}
