import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { QR_CARD_SIZES, qrCardFileName, type QrCardSize, type QrCardText } from "@/lib/qr-card";
import { downloadQrCard } from "@/lib/qr-card-image";

/** Download a designer QR card (name and address on top) in the size picked; never a bare QR. */
export function QrCardDownload({
  url,
  slug,
  text,
  accent,
  defaultSize = "tent",
  compact = false,
}: {
  url: string;
  slug: string;
  text: QrCardText;
  accent?: string | undefined;
  defaultSize?: QrCardSize;
  compact?: boolean;
}) {
  const [size, setSize] = useState<QrCardSize>(defaultSize);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await downloadQrCard(url, size, text, qrCardFileName(slug, text.label, size), accent);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the QR card.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <select
        aria-label="Card size"
        value={size}
        onChange={(e) => setSize(e.target.value as QrCardSize)}
        className="h-8 rounded-lg border border-input bg-card px-2 text-xs"
      >
        {QR_CARD_SIZES.map((s) => (
          <option key={s.id} value={s.id}>
            {s.label}
          </option>
        ))}
      </select>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run()}>
        <Download />
        {busy ? "Making…" : compact ? "Card" : "Download card"}
      </Button>
    </span>
  );
}
