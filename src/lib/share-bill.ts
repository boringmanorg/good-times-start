/*
 * Send a saved bill to the guest on WhatsApp as a picture (no printer needed; owner, 11 Dec 2026).
 * The bill is already in the database: this only draws it (bill-image.ts) and hands it to the
 * phone's share sheet, where the cashier picks WhatsApp and the guest. Where a device can't share
 * pictures (most computers), the picture is saved and WhatsApp opens with the bill as text.
 */
import { toast } from "sonner";
import { getDb, getSettings } from "@/lib/db";
import { supabase } from "@/lib/supabase-app";
import { billSlip } from "@/lib/slip";
import { renderBillImage, type BillBrand } from "@/lib/bill-image";
import { billMessage } from "@/lib/customer-logic";
import { normalisePhone } from "@/lib/customer-logic";
import { waLink } from "@/lib/marketing-logic";
import type { Order } from "@/lib/types";

const brandKey = (id: string) => `billBrand:${id}`;

/** The outlet's brand for the bill picture: fresh when online, else the copy saved on this device. */
async function billBrand(fallbackName: string): Promise<BillBrand> {
  const db = getDb();
  const id = (await db.meta.get("restaurantId"))?.value;
  const base: BillBrand = { name: fallbackName };
  if (typeof id !== "string") return base;
  const cached = (await db.meta.get(brandKey(id)))?.value;
  const saved = typeof cached === "string" ? (JSON.parse(cached) as BillBrand) : null;
  // The share sheet only opens soon after the tap: use the saved brand now and refresh it for next time.
  if (saved) { void fetchBrand(id, fallbackName); return { ...saved, name: fallbackName || saved.name }; }
  if (typeof navigator !== "undefined" && navigator.onLine === false) return base;
  return (await fetchBrand(id, fallbackName)) ?? base;
}

async function fetchBrand(id: string, fallbackName: string): Promise<BillBrand | null> {
  const db = getDb();
  try {
    const query = supabase.from("restaurants").select("name, branding").eq("id", id).maybeSingle();
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500));
    const res = await Promise.race([query, timeout]);
    const row = res && "data" in res ? (res.data as { name?: string; branding?: { tagline?: string; color?: string; logo?: string } } | null) : null;
    if (!row) return null;
    const brand: BillBrand = { name: fallbackName || row.name || "", tagline: row.branding?.tagline, color: row.branding?.color, logo: row.branding?.logo };
    await db.meta.put({ key: brandKey(id), value: JSON.stringify(brand) });
    return brand;
  } catch {
    return null;
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Share a numbered bill as a picture. Call from a tap: phones only open the share sheet for one. */
export async function shareBillOnWhatsApp(order: Order): Promise<void> {
  const settings = await getSettings();
  const brand = await billBrand(settings.name);
  // Laid out as an 80 mm slip, without the UPI code (the guest is already paying or has paid).
  const slip = { ...billSlip(order, settings, { paper: 80, marginMm: 0 }), qr: undefined };
  const blob = await renderBillImage(slip, brand);
  const name = `${(order.billNo || "bill").replace(/[^A-Za-z0-9-]+/g, "-")}.png`;
  const file = new File([blob], name, { type: "image/png" });
  const text = billMessage(order, settings.name);
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    const send = async () => {
      try {
        await nav.share!({ files: [file], text });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // cashier closed the share sheet
        // The phone wants a fresh tap (the picture took a moment): offer one.
        if (e instanceof DOMException && e.name === "NotAllowedError") {
          toast(`Bill ${order.billNo} is ready`, { duration: 20_000, action: { label: "Share bill", onClick: () => { void nav.share!({ files: [file], text }).catch(() => undefined); } } });
          return;
        }
        throw e;
      }
    };
    await send();
    return;
  }
  // No picture sharing here (most computers): save the picture and open WhatsApp with the bill as text.
  download(blob, name);
  window.open(waLink(normalisePhone(order.customer?.phone), text), "_blank", "noopener");
  toast.success("Bill picture saved. Attach it in the WhatsApp chat that opened.");
}
