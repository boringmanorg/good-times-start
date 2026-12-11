/*
 * Designer QR cards (owner, 11 Dec 2026): a downloaded QR is never a bare code. Every card
 * carries the restaurant's name and address at the top, a headline, the QR on a white tile,
 * the table or room name, and a short footer, laid out for each size it is printed or shared
 * at. Pure layout here (tested); qr-card-image.ts draws it on a canvas.
 */

export type QrCardSize = "sticker" | "tent" | "a5" | "a4" | "social";

export interface QrCardSizeInfo {
  id: QrCardSize;
  label: string;
  hint: string;
  width: number;
  height: number;
}

/** Pixel sizes at 300 dpi for print; 1080 × 1350 for WhatsApp and Instagram. */
export const QR_CARD_SIZES: QrCardSizeInfo[] = [
  { id: "sticker", label: "Sticker 3 × 3 in", hint: "Table top or wall", width: 900, height: 900 },
  {
    id: "tent",
    label: "Table card A6",
    hint: "105 × 148 mm, for a stand",
    width: 1240,
    height: 1748,
  },
  { id: "a5", label: "Counter card A5", hint: "148 × 210 mm", width: 1748, height: 2480 },
  {
    id: "a4",
    label: "Poster A4",
    hint: "210 × 297 mm, entrance or window",
    width: 2480,
    height: 3508,
  },
  {
    id: "social",
    label: "WhatsApp / Instagram",
    hint: "1080 × 1350 px, to share",
    width: 1080,
    height: 1350,
  },
];

export const qrCardSize = (id: QrCardSize): QrCardSizeInfo =>
  QR_CARD_SIZES.find((s) => s.id === id) ?? QR_CARD_SIZES[1]!;

export interface QrCardText {
  name: string;
  address?: string;
  headline?: string;
  /** "Table 4", "Room 10A"; empty for a general card. */
  label?: string;
  /** Short line under the label, e.g. "Scan · Order · Pay". */
  subline?: string;
  /** Bottom line, e.g. "Made with XTSY POS · posbyxtsy.club". */
  footer?: string;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface QrCardLayout {
  width: number;
  height: number;
  pad: number;
  header: Box;
  nameSize: number;
  addressSize: number;
  headlineY: number;
  headlineSize: number;
  qr: Box;
  labelY: number;
  labelSize: number;
  sublineY: number;
  sublineSize: number;
  footerY: number;
  footerSize: number;
}

/** Where everything goes on a card of this size. Proportional, so every size reads the same. */
export function qrCardLayout(
  size: QrCardSize,
  text: Pick<QrCardText, "address" | "label">,
): QrCardLayout {
  const { width: W, height: H } = qrCardSize(size);
  const square = H / W < 1.15;
  const u = Math.min(W, H / (square ? 1 : 1.35)); // unit that keeps square and tall cards in step
  const pad = Math.round(u * (square ? 0.045 : 0.06));
  const nameSize = Math.round(u * (square ? 0.065 : 0.095));
  const addressSize = Math.round(u * (square ? 0.028 : 0.036));
  const headerH = Math.round(
    pad * 1.2 + nameSize * 1.15 + (text.address ? addressSize * 2.6 : 0) + pad * 0.8,
  );
  const headlineSize = Math.round(u * (square ? 0.045 : 0.07));
  const labelSize = Math.round(u * (square ? 0.055 : 0.09));
  const sublineSize = Math.round(u * (square ? 0.03 : 0.035));
  const footerSize = Math.round(u * (square ? 0.024 : 0.028));
  const footerY = H - pad * 0.9;
  const headlineY = headerH + pad * 0.9 + headlineSize;
  // Exactly what sits under the QR: label pill, subline, a gap, the footer line and the bottom pad.
  const below =
    (text.label ? pad * 0.6 + labelSize * 1.35 : pad * 0.3) +
    sublineSize * 1.5 +
    sublineSize +
    footerSize +
    pad * 0.9;
  const qrSide = Math.max(
    Math.round(u * 0.25),
    Math.min(Math.round(W - pad * 4), Math.round(H - headlineY - pad * 0.7 - below)),
  );
  const qr = {
    x: Math.round((W - qrSide) / 2),
    y: Math.round(headlineY + pad * 0.7),
    w: qrSide,
    h: qrSide,
  };
  const labelY = qr.y + qr.h + pad * 0.6 + labelSize;
  const sublineY =
    (text.label ? labelY + labelSize * 0.35 : qr.y + qr.h + pad * 0.3) + sublineSize * 1.5;
  return {
    width: W,
    height: H,
    pad,
    header: { x: 0, y: 0, w: W, h: headerH },
    nameSize,
    addressSize,
    headlineY,
    headlineSize,
    qr,
    labelY,
    labelSize,
    sublineY,
    sublineSize,
    footerY,
    footerSize,
  };
}

/** Breaks text into at most `maxLines` lines that fit `maxWidth`, ending with "…" when cut. */
export function wrapText(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]!;
    if (measure(next) <= maxWidth || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i]!;
    if (lines.length === maxLines) {
      line = "";
      break;
    }
  }
  if (line) lines.push(line);
  if (
    lines.length > maxLines ||
    (lines.length === maxLines && words.join(" ") !== lines.join(" "))
  ) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1] ?? "";
    while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1).trimEnd();
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

/** File name for a downloaded card: "tab-bistro-table-4-a6.png". */
export function qrCardFileName(slug: string, label: string | undefined, size: QrCardSize): string {
  const part = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const sizePart = size === "tent" ? "a6" : size;
  return (
    [part(slug) || "qr", label ? part(label) : "", sizePart].filter(Boolean).join("-") + ".png"
  );
}
