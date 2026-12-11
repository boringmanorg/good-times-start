import QRCode from "qrcode";
import { qrCardLayout, qrCardSize, wrapText, type QrCardSize, type QrCardText } from "./qr-card";

/*
 * Draws a designer QR card (qr-card.ts layout) on a canvas and returns a PNG data URL.
 * Browser only. Colours: cream card, ink header, the brand accent for the QR frame and label.
 */
const INK = "#1F2230";
const CREAM = "#FAF7F2";
const MUTED = "#5B6173";

function font(weight: number, size: number, family: "brand" | "body"): string {
  return family === "brand"
    ? `${size}px Staatliches, "Arial Narrow", Impact, sans-serif`
    : `${weight} ${size}px Manrope, "Segoe UI", Arial, sans-serif`;
}

async function fontsReady(): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load(font(400, 40, "brand")),
      document.fonts.load(font(700, 20, "body")),
      document.fonts.load(font(800, 20, "body")),
    ]);
  } catch {
    /* fallback fonts are fine */
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function drawQrCard(
  url: string,
  card: QrCardSize,
  text: QrCardText,
  accent = "#A12444",
): Promise<string> {
  await fontsReady();
  const { width: W, height: H } = qrCardSize(card);
  const L = qrCardLayout(card, text);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw the QR card.");
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Card
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, W, H);
  // Header: name and address on top
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, L.header.h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, L.header.h - Math.max(4, L.pad * 0.12), W, Math.max(4, L.pad * 0.12));
  ctx.fillStyle = CREAM;
  let size = L.nameSize;
  ctx.font = font(400, size, "brand");
  while (
    ctx.measureText(text.name.toUpperCase()).width > W - L.pad * 2 &&
    size > L.nameSize * 0.55
  ) {
    size -= 2;
    ctx.font = font(400, size, "brand");
  }
  let y = L.pad * 1.1 + size;
  ctx.fillText(text.name.toUpperCase(), W / 2, y);
  if (text.address) {
    ctx.font = font(600, L.addressSize, "body");
    ctx.fillStyle = "rgba(250,247,242,0.82)";
    for (const line of wrapText((s) => ctx.measureText(s).width, text.address, W - L.pad * 2, 2)) {
      y += L.addressSize * 1.3;
      ctx.fillText(line, W / 2, y);
    }
  }
  // Headline
  ctx.fillStyle = INK;
  ctx.font = font(800, L.headlineSize, "body");
  ctx.fillText(text.headline || "Scan to order", W / 2, L.headlineY);
  // QR tile with accent frame
  const frame = Math.max(6, Math.round(L.pad * 0.18));
  ctx.fillStyle = accent;
  roundRect(
    ctx,
    L.qr.x - frame * 2,
    L.qr.y - frame * 2,
    L.qr.w + frame * 4,
    L.qr.h + frame * 4,
    L.pad * 0.45,
  );
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  roundRect(
    ctx,
    L.qr.x - frame,
    L.qr.y - frame,
    L.qr.w + frame * 2,
    L.qr.h + frame * 2,
    L.pad * 0.35,
  );
  ctx.fill();
  const code = await loadImage(
    await QRCode.toDataURL(url, {
      width: L.qr.w,
      margin: 1,
      errorCorrectionLevel: "Q",
      color: { dark: INK, light: "#FFFFFFFF" },
    }),
  );
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(code, L.qr.x, L.qr.y, L.qr.w, L.qr.h);
  // Table / room label
  if (text.label) {
    ctx.font = font(400, L.labelSize, "brand");
    const w = ctx.measureText(text.label.toUpperCase()).width + L.pad * 1.2;
    ctx.fillStyle = accent;
    roundRect(
      ctx,
      (W - w) / 2,
      L.labelY - L.labelSize * 0.92,
      w,
      L.labelSize * 1.22,
      L.labelSize * 0.61,
    );
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(text.label.toUpperCase(), W / 2, L.labelY);
  }
  if (text.subline) {
    ctx.fillStyle = MUTED;
    ctx.font = font(700, L.sublineSize, "body");
    ctx.fillText(text.subline, W / 2, L.sublineY);
  }
  if (text.footer) {
    ctx.fillStyle = MUTED;
    ctx.font = font(600, L.footerSize, "body");
    ctx.fillText(text.footer, W / 2, L.footerY);
  }
  return canvas.toDataURL("image/png");
}

/** Draws and downloads the card. */
export async function downloadQrCard(
  url: string,
  size: QrCardSize,
  text: QrCardText,
  fileName: string,
  accent?: string | undefined,
): Promise<void> {
  const href = await drawQrCard(url, size, text, accent);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  a.click();
}
