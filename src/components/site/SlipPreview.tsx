import { useDeferredValue, useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { pageWidth, type PaperWidth } from "@/lib/slip-maker";

const NAMES: Record<PaperWidth, string> = { "58": "58 mm roll", "80": "80 mm roll", a5: "A5 page", a4: "A4 page" };

/** The live slip beside a free maker, with the paper choice and the print button. The slip is the same page that prints. */
export function SlipPreview({ html, paper, onPaper, title, onPrinted, papers = ["58", "80", "a5"] }: { html: string; paper: PaperWidth; onPaper: (p: PaperWidth) => void; title: string; onPrinted?: () => void; papers?: PaperWidth[] }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(420);
  // A page wider than the phone is drawn smaller, so the amounts on the right are always in view.
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(() => setRoom(el.clientWidth - 24));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const wide = (parseFloat(pageWidth(paper)) * 96) / 25.4;
  const scale = room > 0 ? Math.min(1, room / wide) : 1;
  const shown = useDeferredValue(html);
  const measure = () => {
    const slip = frame.current?.contentDocument?.querySelector(".s");
    if (slip) setHeight(Math.ceil(slip.getBoundingClientRect().height) + 4);
  };
  const print = () => {
    // A roll has no page length: give the page the slip's own height, so no blank paper feeds out.
    const mm = Math.ceil((height * 25.4) / 96) + 4;
    const page = paper === "a5" || paper === "a4" ? html : html.replace(`${pageWidth(paper)} 200mm`, `${pageWidth(paper)} ${Math.max(mm, 60)}mm`);
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(page);
      w.document.close();
      w.focus();
      w.setTimeout(() => w.print(), 150);
    } else frame.current?.contentWindow?.print();
    onPrinted?.();
  };
  return (
    <div>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm">
        <legend className="mb-1.5 font-semibold">Paper</legend>
        {papers.map((id) => (
          <label key={id} className={`cursor-pointer rounded-full border px-3 py-1.5 font-semibold has-[:focus-visible]:outline-2 ${paper === id ? "border-[#A12444] bg-[#A12444] text-white" : "border-[#958a78] bg-white"}`}>
            <input type="radio" name="paper" className="sr-only" checked={paper === id} onChange={() => onPaper(id)} />{NAMES[id]}
          </label>
        ))}
      </fieldset>
      <div ref={box} className="mt-3 max-h-[640px] overflow-auto rounded-xl border border-[#14151F]/15 bg-[#e9e4da] p-3">
        <div className="mx-auto overflow-hidden" style={{ width: wide * scale, height: height * scale }}>
          <iframe ref={frame} title={title} srcDoc={shown} onLoad={measure} style={{ height, width: pageWidth(paper), transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: "0 0" }} className="block max-w-none border-0 bg-white" />
        </div>
      </div>
      <button type="button" onClick={print} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#A12444] px-5 py-3 font-bold text-white"><Printer className="size-4" />Print or save as PDF</button>
      <p className="mt-2 text-xs text-[#14151F]/70">To get a PDF, choose “Save as PDF” as the printer. Nothing you type is sent anywhere or kept.</p>
    </div>
  );
}
