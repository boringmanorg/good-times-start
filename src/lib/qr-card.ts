/*
 * Designer QR cards (owner, 11 Dec 2026): a downloaded QR is never a bare code. Every card is
 * in the website/app look (xtsy.one: cream card, ink header, crimson accents, Staatliches and
 * Manrope): the outlet's name and address on top, a headline, a branded QR (rounded dots,
 * crimson corner eyes, the XTSY mark in the centre) on a white tile, the table or room pill,
 * a scan line, and the XTSY POS strap at the foot. Pure layout here (tested);
 * qr-card-image.ts draws it on a canvas.
 */

export type QrCardSize = "sticker" | "tent" | "a5" | "a4" | "social";

export interface QrCardSizeInfo { id: QrCardSize; label: string; hint: string; width: number; height: number }

/** Pixel sizes at 300 dpi for print; 1080 × 1350 for WhatsApp and Instagram. */
export const QR_CARD_SIZES: QrCardSizeInfo[] = [
  { id: "sticker", label: "Sticker 3 × 3 in", hint: "Table top or wall", width: 900, height: 900 },
  { id: "tent", label: "Table card A6", hint: "105 × 148 mm, for a stand", width: 1240, height: 1748 },
  { id: "a5", label: "Counter card A5", hint: "148 × 210 mm", width: 1748, height: 2480 },
  { id: "a4", label: "Poster A4", hint: "210 × 297 mm, entrance or window", width: 2480, height: 3508 },
  { id: "social", label: "WhatsApp / Instagram", hint: "1080 × 1350 px, to share", width: 1080, height: 1350 },
];

export const qrCardSize = (id: QrCardSize): QrCardSizeInfo => QR_CARD_SIZES.find((s) => s.id === id) ?? QR_CARD_SIZES[1]!;

export interface QrCardText {
  name: string;
  address?: string;
  /** Small letter-spaced line above the name, e.g. "Scan · Order · Pay". */
  eyebrow?: string;
  headline?: string;
  /** "Table 4", "Room 10A"; empty for a general card. */
  label?: string;
  /** Short line under the QR. */
  subline?: string;
}

/** The card's colours: the website/app palette (styles.css .theme-xtsy). */
export const CARD_COLORS = { ink: "#1F2230", cream: "#FAF7F2", crimson: "#A12444", rose: "#E8B4C0", muted: "#5B6173" } as const;

export interface Box { x: number; y: number; w: number; h: number }
export interface QrCardLayout {
  width: number; height: number;
  pad: number;
  header: Box;
  /** 0 = no eyebrow (sticker). */
  eyebrowSize: number; nameSize: number; addressSize: number; addressLines: number; ruleH: number;
  headlineY: number; headlineSize: number;
  tile: Box;
  qr: Box;
  labelY: number; labelSize: number;
  sublineY: number; sublineSize: number;
  strap: Box; strapSize: number;
}

/**
 * Where everything goes on a card of this size. Proportional, so every size reads the same,
 * and the body (headline → QR → label → scan line) is centred between the header and the strap,
 * so no size is left with empty space at the foot.
 */
export function qrCardLayout(size: QrCardSize, text: Pick<QrCardText, "address" | "label" | "subline">): QrCardLayout {
  const { width: W, height: H } = qrCardSize(size);
  const square = H / W < 1.15;
  // A 3-inch sticker gives the QR every millimetre: no eyebrow, a one-line address.
  const compact = size === "sticker";
  const addressLines = compact ? 1 : 2;
  const u = Math.min(W, H / (square ? 1 : 1.35));
  const pad = Math.round(u * (square ? 0.05 : 0.065));
  const eyebrowSize = compact ? 0 : Math.round(u * (square ? 0.026 : 0.03));
  const nameSize = Math.round(u * (square ? 0.075 : 0.1));
  const addressSize = Math.round(u * (square ? 0.027 : 0.033));
  const ruleH = Math.max(6, Math.round(u * 0.008));
  const headerH = Math.round(pad * 0.9 + eyebrowSize * 1.9 + nameSize * 1.05 + (text.address ? addressSize * (0.5 + 1.3 * addressLines) - addressSize * 0.35 : 0) + pad * 0.75 + ruleH);
  const strapSize = Math.round(u * (square ? 0.026 : 0.028));
  const strapH = Math.round(strapSize * 3.2);
  const strap = { x: 0, y: H - strapH, w: W, h: strapH };

  const headlineSize = Math.round(u * (compact ? 0.045 : square ? 0.055 : 0.075));
  const labelSize = Math.round(u * (square ? 0.05 : 0.07));
  const sublineSize = Math.round(u * (square ? 0.026 : 0.032));
  const tilePad = Math.round(u * (compact ? 0.02 : square ? 0.025 : 0.035));
  const gap = Math.round(pad * (square ? 0.45 : 0.6));

  const above = headlineSize * 1.1 + gap;
  const below = (text.label ? gap + labelSize * 1.3 : 0) + (text.subline ? gap * 0.8 + sublineSize * 1.2 : 0);
  const bodyTop = headerH + gap;
  const bodyBottom = strap.y - gap;
  const qrSide = Math.max(
    Math.round(u * 0.25),
    Math.min(Math.round(W - pad * 2 - tilePad * 2), Math.round(bodyBottom - bodyTop - above - below - tilePad * 2)),
  );
  const block = above + qrSide + tilePad * 2 + below;
  const top = bodyTop + Math.max(0, (bodyBottom - bodyTop - block) / 2);

  const headlineY = Math.round(top + headlineSize * 0.95);
  const tile = { x: Math.round((W - qrSide) / 2 - tilePad), y: Math.round(top + above), w: qrSide + tilePad * 2, h: qrSide + tilePad * 2 };
  const qr = { x: tile.x + tilePad, y: tile.y + tilePad, w: qrSide, h: qrSide };
  const labelY = Math.round(tile.y + tile.h + gap + labelSize * 1.0);
  const sublineY = Math.round((text.label ? labelY + labelSize * 0.3 : tile.y + tile.h) + gap * 0.8 + sublineSize);
  return {
    width: W, height: H, pad,
    header: { x: 0, y: 0, w: W, h: headerH }, eyebrowSize, nameSize, addressSize, addressLines, ruleH,
    headlineY, headlineSize, tile, qr, labelY, labelSize, sublineY, sublineSize, strap, strapSize,
  };
}

/** Modules in the three finder patterns (drawn as custom "eyes"), for a QR of `size` modules. */
export function inFinder(size: number, r: number, c: number): boolean {
  const near = (v: number, start: number) => v >= start && v < start + 7;
  return (near(r, 0) && near(c, 0)) || (near(r, 0) && near(c, size - 7)) || (near(r, size - 7) && near(c, 0));
}

/** The centre square kept clear for the XTSY mark: about 22% of the code, odd-sized and centred. */
export function logoHole(size: number): { from: number; to: number } {
  let n = Math.round(size * 0.22);
  if (n % 2 === 0) n += 1;
  const from = Math.floor((size - n) / 2);
  return { from, to: from + n - 1 };
}

/** Breaks text into at most `maxLines` lines that fit `maxWidth`, ending with "…" when cut. */
export function wrapText(measure: (s: string) => number, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i]!;
    if (measure(next) <= maxWidth || !line) { line = next; continue; }
    lines.push(line);
    line = words[i]!;
    if (lines.length === maxLines) { line = ""; break; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines || (lines.length === maxLines && words.join(" ") !== lines.join(" "))) {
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
  const part = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const sizePart = size === "tent" ? "a6" : size;
  return [part(slug) || "qr", label ? part(label) : "", sizePart].filter(Boolean).join("-") + ".png";
}
