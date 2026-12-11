/*
 * A bill as a picture for WhatsApp, for outlets with no printer (owner, 11 Dec 2026): the same
 * slip the printer would print, under the outlet's brand band (logo, colour, name, tagline). The
 * bill is already saved; this only draws and shares it. Nothing is stored or uploaded.
 *
 * `billImageLayout` is pure (tested in bill-image.test.ts); `renderBillImage` draws it on a canvas.
 */
import type { Slip } from "./slip";

export interface BillBrand {
  name: string;
  tagline?: string | undefined;
  /** #rrggbb; ink when missing or not a colour. */
  color?: string | undefined;
  /** Small data-URL logo from the brand settings. */
  logo?: string | undefined;
}

export interface DrawText { kind: "text"; x: number; y: number; text: string; size: number; bold: boolean; align: "left" | "center" | "right"; color: string; mono: boolean }
export interface DrawRect { kind: "rect"; x: number; y: number; w: number; h: number; color: string }
export interface DrawImage { kind: "image"; x: number; y: number; w: number; h: number; src: string }
export type DrawOp = DrawText | DrawRect | DrawImage;

export const IMAGE_WIDTH = 720;
const PAD = 40;
const INK = "#1f2230";
const HEX = /^#[0-9a-f]{6}$/i;

/** Readable text on a brand colour: white on dark colours, ink on light ones. */
export function textOn(color: string): string {
  if (!HEX.test(color)) return "#ffffff";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.6 ? INK : "#ffffff";
}

/** Everything to draw, top to bottom, and the picture's height. */
export function billImageLayout(slip: Slip, brand: BillBrand): { ops: DrawOp[]; width: number; height: number } {
  const ops: DrawOp[] = [];
  const band = HEX.test(brand.color ?? "") ? (brand.color as string) : INK;
  const onBand = textOn(band);
  const logo = brand.logo && /^data:image\/(png|jpe?g|webp);base64,/i.test(brand.logo) ? brand.logo : undefined;
  const bandH = brand.tagline ? 150 : 120;
  ops.push({ kind: "rect", x: 0, y: 0, w: IMAGE_WIDTH, h: bandH, color: band });
  let textX = PAD;
  if (logo) {
    ops.push({ kind: "image", x: PAD, y: (bandH - 80) / 2, w: 80, h: 80, src: logo });
    textX = PAD + 100;
  }
  ops.push({ kind: "text", x: textX, y: brand.tagline ? 62 : 72, text: brand.name || "Bill", size: 36, bold: true, align: "left", color: onBand, mono: false });
  if (brand.tagline) ops.push({ kind: "text", x: textX, y: 104, text: brand.tagline.slice(0, 60), size: 20, bold: false, align: "left", color: onBand, mono: false });

  // The slip itself: monospace, the font sized so its columns fill the receipt width.
  const cols = slip.cols ?? 42;
  const size = Math.min(26, Math.floor((IMAGE_WIDTH - PAD * 2) / (cols * 0.6)));
  let y = bandH + PAD;
  for (const line of slip.lines) {
    const scale = line.size === "big" ? 1.6 : line.size === "tall" ? 1.3 : 1;
    const lineSize = Math.floor(size * (line.size === "big" ? Math.min(1.6, cols / (line.text.length || 1)) : scale));
    y += Math.round(lineSize * 1.35);
    if (!line.text.trim()) continue;
    const align = line.align ?? "left";
    const x = align === "center" ? IMAGE_WIDTH / 2 : align === "right" ? IMAGE_WIDTH - PAD : PAD;
    ops.push({ kind: "text", x, y, text: line.text, size: lineSize, bold: !!line.bold, align, color: INK, mono: true });
  }
  // The slip already ends with its footer ("Billed with XTSY POS"); a little paper below it.
  y += PAD;
  return { ops, width: IMAGE_WIDTH, height: y };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Draws the bill and returns it as a PNG. Browser only. */
export async function renderBillImage(slip: Slip, brand: BillBrand): Promise<Blob> {
  const { ops, width, height } = billImageLayout(slip, brand);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This device can't draw the bill picture.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  for (const op of ops) {
    if (op.kind === "rect") { ctx.fillStyle = op.color; ctx.fillRect(op.x, op.y, op.w, op.h); continue; }
    if (op.kind === "image") { const img = await loadImage(op.src); if (img) ctx.drawImage(img, op.x, op.y, op.w, op.h); continue; }
    ctx.fillStyle = op.color;
    ctx.textAlign = op.align;
    ctx.font = `${op.bold ? "700" : "400"} ${op.size}px ${op.mono ? "'Courier New', Courier, monospace" : "Manrope, 'Segoe UI', Roboto, sans-serif"}`;
    ctx.fillText(op.text, op.x, op.y);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't make the bill picture."))), "image/png"));
}
