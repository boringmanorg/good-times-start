import { useMemo, useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Board } from "@/lib/front-desk/board";
import { SHEET_TITLES, sheetFile, sheetHtml, type SheetKind } from "@/lib/front-desk/sheets";

/** One sheet as it will print, with Print and Download PDF. */
export function SheetView({
  kind,
  board,
  day,
  logo,
}: {
  kind: SheetKind;
  board: Board;
  day: string;
  logo: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [busy, setBusy] = useState(false);
  const html = useMemo(
    () => sheetHtml(kind, board, day, logo ? new URL(logo, window.location.origin).href : ""),
    [kind, board, day, logo],
  );

  const download = async () => {
    setBusy(true);
    try {
      const { sheetPdf } = await import("@/lib/front-desk/sheet-pdf");
      const url = URL.createObjectURL(await sheetPdf(kind, board, day, logo));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${sheetFile(kind, day)}.pdf`;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      toast.error(
        "The PDF couldn't be made. Check the internet connection and try again, or use Print.",
      );
    } finally {
      setBusy(false);
    }
  };
  const print = () => {
    const w = frame.current?.contentWindow;
    if (w) {
      w.focus();
      w.print();
    }
  };

  return (
    <section aria-label={SHEET_TITLES[kind]}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-semibold">{SHEET_TITLES[kind]}</h2>
        <Button variant="secondary" onClick={print}>
          <Printer className="size-4" />
          Print
        </Button>
        <Button onClick={() => void download()} disabled={busy}>
          <Download className="size-4" />
          {busy ? "Making PDF…" : "Download PDF"}
        </Button>
      </div>
      {/* On a phone the page keeps its paper width and scrolls sideways in its own box. */}
      <div className="overflow-x-auto rounded-xl border border-border bg-white">
        <iframe
          ref={frame}
          title={SHEET_TITLES[kind]}
          srcDoc={html}
          className="block w-full min-w-[46rem]"
          style={{ height: "min(70rem, 78dvh)" }}
        />
      </div>
    </section>
  );
}
