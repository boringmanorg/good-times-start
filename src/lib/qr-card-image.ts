import { tm } from "@/lib/tm";
import QRCode from "qrcode";
import logo from "@/assets/logo.png";
import { CARD_COLORS as C, inFinder, logoHole, qrCardLayout, qrCardSize, wrapText, type QrCardSize, type QrCardText } from "./qr-card";

/*
 * Draws a designer QR card (qr-card.ts layout) on a canvas and returns a PNG data URL. Browser
 * only. The website/app look: ink header with a rose eyebrow and crimson rule, Staatliches
 * headings, a white QR tile with rounded dots, crimson corner eyes and the XTSY mark in the
 * centre (error correction H keeps it scannable), a crimson table pill, and the XTSY POS strap.
 */

const brand = (size: number) => `${size}px Staatliches, "Arial Narrow", Impact, sans-serif`;
const body = (weight: number, size: number) => `${weight} ${size}px Manrope, "Segoe UI", Arial, sans-serif`;

async function fontsReady(): Promise<void> {
  try {
    await Promise.all([document.fonts.load(brand(40)), document.fonts.load(body(600, 20)), document.fonts.load(body(700, 20))]);
  } catch { /* fallback fonts are fine */ }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
}

/** Letter-spaced text centred on x (canvas letterSpacing isn't in Chrome 109). */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, spacing: number) {
  const chars = [...text];
  const width = chars.reduce((w, ch) => w + ctx.measureText(ch).width, 0) + spacing * (chars.length - 1);
  let cx = x - width / 2;
  ctx.textAlign = "left";
  for (const ch of chars) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
  ctx.textAlign = "center";
}

/** Shrinks the font until the text fits; returns the size used. */
function fit(ctx: CanvasRenderingContext2D, text: string, start: number, maxWidth: number, font: (s: number) => string): number {
  let s = start;
  ctx.font = font(s);
  while (ctx.measureText(text).width > maxWidth && s > start * 0.5) { s -= 2; ctx.font = font(s); }
  return s;
}

function drawQr(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, side: number, mark: HTMLImageElement | null) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "H" });
  const n = modules.size;
  const cell = side / n;
  const hole = mark ? logoHole(n) : null;
  ctx.fillStyle = C.ink;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!modules.get(r, c) || inFinder(n, r, c)) continue;
      if (hole && r >= hole.from && r <= hole.to && c >= hole.from && c <= hole.to) continue;
      roundRect(ctx, x + c * cell + cell * 0.06, y + r * cell + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.32);
      ctx.fill();
    }
  }
  // Corner eyes: crimson rounded ring, ink rounded centre.
  for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]] as const) {
    const ex = x + c * cell, ey = y + r * cell;
    ctx.fillStyle = C.crimson;
    roundRect(ctx, ex, ey, cell * 7, cell * 7, cell * 2); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    roundRect(ctx, ex + cell, ey + cell, cell * 5, cell * 5, cell * 1.4); ctx.fill();
    ctx.fillStyle = C.ink;
    roundRect(ctx, ex + cell * 2, ey + cell * 2, cell * 3, cell * 3, cell * 0.9); ctx.fill();
  }
  if (hole && mark) {
    const s = (hole.to - hole.from + 1) * cell;
    const hx = x + hole.from * cell, hy = y + hole.from * cell;
    ctx.fillStyle = C.cream;
    roundRect(ctx, hx + cell * 0.4, hy + cell * 0.4, s - cell * 0.8, s - cell * 0.8, cell * 1.6); ctx.fill();
    const m = s * 0.16;
    ctx.drawImage(mark, hx + m, hy + m, s - m * 2, s - m * 2);
  }
}

export async function drawQrCard(url: string, card: QrCardSize, text: QrCardText): Promise<string> {
  await fontsReady();
  const mark = await loadImage(logo).catch(() => null);
  const { width: W, height: H } = qrCardSize(card);
  const L = qrCardLayout(card, text);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the QR card.");
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const inner = W - L.pad * 2;

  ctx.fillStyle = C.cream; ctx.fillRect(0, 0, W, H);

  // Header: eyebrow, name, address on ink; crimson rule under it.
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, L.header.h - L.ruleH);
  ctx.fillStyle = C.crimson; ctx.fillRect(0, L.header.h - L.ruleH, W, L.ruleH);
  let y = L.pad * 0.9 + L.eyebrowSize;
  if (L.eyebrowSize) {
    ctx.fillStyle = C.rose;
    ctx.font = brand(L.eyebrowSize);
    spaced(ctx, (text.eyebrow || "Scan · Order · Pay").toUpperCase(), W / 2, y, L.eyebrowSize * 0.28);
  }
  const name = tm(text.name.toUpperCase());
  const nameSize = fit(ctx, name, L.nameSize, inner, brand);
  y += L.eyebrowSize * 0.9 + nameSize;
  ctx.fillStyle = C.cream;
  ctx.fillText(name, W / 2, y);
  if (text.address) {
    ctx.font = body(600, L.addressSize);
    ctx.fillStyle = "rgba(250,247,242,0.78)";
    y += L.addressSize * 0.5;
    for (const line of wrapText((s) => ctx.measureText(s).width, text.address, inner, L.addressLines)) {
      y += L.addressSize * 1.3;
      ctx.fillText(line, W / 2, y);
    }
  }

  // Headline in Staatliches, as the website's headings.
  ctx.fillStyle = C.ink;
  const headline = (text.headline || "Scan to order").toUpperCase();
  fit(ctx, headline, L.headlineSize, inner, brand);
  ctx.fillText(headline, W / 2, L.headlineY);

  // QR tile: white card, soft shadow, hairline edge.
  const radius = L.pad * 0.55;
  ctx.save();
  ctx.shadowColor = "rgba(31,34,48,0.14)";
  ctx.shadowBlur = L.pad * 0.6;
  ctx.shadowOffsetY = L.pad * 0.15;
  ctx.fillStyle = "#FFFFFF";
  roundRect(ctx, L.tile.x, L.tile.y, L.tile.w, L.tile.h, radius); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = "rgba(31,34,48,0.10)";
  ctx.lineWidth = Math.max(2, L.pad * 0.03);
  roundRect(ctx, L.tile.x, L.tile.y, L.tile.w, L.tile.h, radius); ctx.stroke();
  drawQr(ctx, url, L.qr.x, L.qr.y, L.qr.w, mark);

  if (text.label) {
    const label = text.label.toUpperCase();
    ctx.font = brand(L.labelSize);
    const w = ctx.measureText(label).width + L.labelSize * 1.4;
    ctx.fillStyle = C.crimson;
    roundRect(ctx, (W - w) / 2, L.labelY - L.labelSize * 0.95, w, L.labelSize * 1.3, L.labelSize * 0.65); ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(label, W / 2, L.labelY);
  }
  if (text.subline) {
    ctx.fillStyle = C.muted;
    fit(ctx, text.subline, L.sublineSize, inner, (s) => body(700, s));
    ctx.fillText(text.subline, W / 2, L.sublineY);
  }

  // XTSY POS strap: mark · XTSY POS · posbyxtsy.club
  const S = L.strap;
  ctx.fillStyle = C.ink; ctx.fillRect(S.x, S.y, S.w, S.h);
  const mid = S.y + S.h / 2;
  const markSide = L.strapSize * 1.5;
  const siteText = "posbyxtsy.club";
  ctx.font = brand(L.strapSize * 1.15);
  const brandW = ctx.measureText("XTSY™ POS").width;
  ctx.font = body(700, L.strapSize * 0.85);
  const siteW = ctx.measureText(siteText).width;
  const dot = L.strapSize * 0.9;
  const markW = mark ? markSide + L.strapSize * 0.45 : 0;
  let sx = (W - (markW + brandW + dot * 2 + siteW)) / 2;
  if (mark) {
    ctx.fillStyle = C.cream;
    roundRect(ctx, sx, mid - markSide / 2, markSide, markSide, markSide * 0.22); ctx.fill();
    ctx.drawImage(mark, sx + markSide * 0.12, mid - markSide * 0.38, markSide * 0.76, markSide * 0.76);
    sx += markW;
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = C.cream;
  ctx.font = brand(L.strapSize * 1.15);
  ctx.fillText("XTSY™ POS", sx, mid + L.strapSize * 0.06);
  sx += brandW + dot;
  ctx.fillStyle = C.rose;
  ctx.beginPath(); ctx.arc(sx, mid, L.strapSize * 0.12, 0, Math.PI * 2); ctx.fill();
  sx += dot;
  ctx.font = body(700, L.strapSize * 0.85);
  ctx.fillText(siteText, sx, mid);

  return canvas.toDataURL("image/png");
}

/** Draws and downloads the card. */
export async function downloadQrCard(url: string, size: QrCardSize, text: QrCardText, fileName: string): Promise<void> {
  const href = await drawQrCard(url, size, text);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  a.click();
}
