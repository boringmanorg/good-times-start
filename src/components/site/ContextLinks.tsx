import { CONTEXT_LINKS, contextParts } from "@/lib/context-links";

/** "Where to go next": one paragraph with links inside its sentences (context-links.ts). */
export function ContextLinks({ path, className = "" }: { path: string; className?: string }) {
  const text = CONTEXT_LINKS[path];
  if (!text) return null;
  return (
    <section className={`rounded-2xl bg-white p-6 text-[#1F2230] ${className}`}>
      <h2 className="font-sans text-2xl font-extrabold normal-case">Where to go next</h2>
      <p className="mt-3 max-w-[75ch] leading-relaxed">
        {contextParts(text).map((p) => typeof p === "string" ? p : <a key={p.href} href={p.href} className="text-primary underline underline-offset-4">{p.text}</a>)}
      </p>
    </section>
  );
}
