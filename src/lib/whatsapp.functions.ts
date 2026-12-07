import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendTemplate, whatsappKeys } from "./whatsapp/cloud-api.server";
import { rejectOversizedLists } from "./input-limits";

/* Automatic WhatsApp sending. Every call checks, on the server, that the
   signed-in person may do it; the browser never sees the WhatsApp keys. */

type Ctx = { supabase: { from: (table: string) => any }; userId: string }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function roleIn(ctx: Ctx, restaurantId: string): Promise<string | null> {
  const { data } = await ctx.supabase.from("restaurant_members").select("role")
    .eq("restaurant_id", restaurantId).eq("user_id", ctx.userId).maybeSingle();
  return (data as { role?: string } | null)?.role ?? null;
}
const isAdminRole = (role: string | null) => role === "owner" || role === "manager";
/** Roles that handle guest orders (guestOrders.handle in permissions.ts). */
const ORDER_HANDLERS = new Set(["owner", "manager", "cashier", "captain"]);

/** Is automatic sending switched on for this deployment? */
export const whatsappStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ restaurantId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!isAdminRole(await roleIn(context as unknown as Ctx, data.restaurantId))) throw new Error("Only the owner or a manager can do this.");
    return { configured: !!whatsappKeys() };
  });

const campaignInput = z.object({
  restaurantId: z.string().uuid(),
  campaignId: z.string().uuid(),
  template: z.string().trim().regex(/^[a-z0-9_]{1,512}$/, "Template names use lower-case letters, numbers and underscores"),
  language: z.string().trim().regex(/^[a-z]{2,3}(_[A-Z]{2})?$/).default("en"),
  /** Values for {{1}}, {{2}}… The text "{name}" is replaced with each guest's first name. */
  params: z.array(z.string().max(200)).max(5).default([]),
  recipients: z.array(z.object({ wa: z.string().regex(/^[0-9]{11,15}$/), name: z.string().max(80).default("") })).min(1).max(25),
});

/** Send one batch of a campaign (the screen sends 25 at a time and shows progress). */
export const sendWhatsappCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => campaignInput.parse(rejectOversizedLists(input, { params: 5, recipients: 25 })))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    if (!isAdminRole(await roleIn(ctx, data.restaurantId))) throw new Error("Only the owner or a manager can send campaigns.");
    const keys = whatsappKeys();
    if (!keys) throw new Error("Automatic WhatsApp isn't set up yet. Use one-tap sending, or add the WhatsApp keys first.");
    // The campaign must belong to this restaurant (row-level security also checks).
    const { data: campaign } = await ctx.supabase.from("marketing_campaigns").select("id, template, mode").eq("id", data.campaignId).eq("restaurant_id", data.restaurantId).maybeSingle();
    if (!campaign) throw new Error("Campaign not found.");
    // Marketing is a paid feature: check the outlet's plan on the server, not only on screen.
    const { data: account } = await ctx.supabase.from("restaurants").select("account_id").eq("id", data.restaurantId).maybeSingle();
    const accountId = (account as { account_id?: string | null } | null)?.account_id ?? null;
    if (accountId) {
      const { data: allowedPlan } = await (ctx.supabase as unknown as { rpc: (f: string, a: object) => Promise<{ data: unknown }> })
        .rpc("account_feature", { _account: accountId, _feature: "marketing" });
      if (allowedPlan !== true) throw new Error("Marketing isn't part of this outlet's plan.");
    }
    // Send only the template saved on the campaign, with the guest's first name as its one value;
    // the caller can't choose other templates or message text.
    const template = String((campaign as { template?: string }).template ?? "").trim();
    if (!/^[a-z0-9_]{1,512}$/.test(template)) throw new Error("This campaign has no WhatsApp template.");
    // Never message anyone twice in one campaign, even if the screen retries.
    const { data: already } = await ctx.supabase.from("marketing_sends").select("phone").eq("campaign_id", data.campaignId).eq("status", "sent");
    const done = new Set(((already ?? []) as { phone: string }[]).map((r) => r.phone));
    // Only message guests of this restaurant who agreed to WhatsApp messages; never caller-chosen numbers.
    const { data: optedIn } = await ctx.supabase.from("guest_orders").select("customer_phone, customer_name")
      .eq("restaurant_id", data.restaurantId).eq("whatsapp_opt_in", true).limit(10000);
    // Phone → the name the guest gave; the message uses this, never a name sent by the caller.
    const allowed = new Map<string, string>();
    for (const g of (optedIn ?? []) as { customer_phone: string; customer_name: string | null }[]) {
      const d = g.customer_phone.replace(/\D/g, "");
      const wa = d.length === 10 ? `91${d}` : d;
      if (!allowed.has(wa) || !allowed.get(wa)) allowed.set(wa, g.customer_name ?? "");
    }
    // Guests saved at the counter whose WhatsApp consent staff recorded on the Guests page.
    const { data: savedGuests } = await ctx.supabase.from("restaurant_records").select("payload")
      .eq("restaurant_id", data.restaurantId).eq("kind", "customer").eq("deleted", false)
      .eq("payload->whatsapp->>optIn", "true").limit(10000);
    for (const g of (savedGuests ?? []) as { payload: { phone?: string; name?: string } }[]) {
      const d = String(g.payload?.phone ?? "").replace(/\D/g, "");
      if (d.length >= 10) allowed.set(`91${d.slice(-10)}`, String(g.payload?.name ?? ""));
    }

    const results: { wa: string; ok: boolean; error?: string }[] = [];
    for (const r of data.recipients) {
      if (done.has(r.wa)) { results.push({ wa: r.wa, ok: true }); continue; }
      if (!allowed.has(r.wa)) { results.push({ wa: r.wa, ok: false, error: "This guest hasn't agreed to WhatsApp messages." }); continue; }
      const first = (allowed.get(r.wa) ?? "").trim().split(/\s+/)[0]?.slice(0, 40) || "there";
      const sent = await sendTemplate(keys, { to: r.wa, template, language: data.language, bodyParams: [first] });
      results.push(sent.ok ? { wa: r.wa, ok: true } : { wa: r.wa, ok: false, error: sent.error });
      await ctx.supabase.from("marketing_sends").upsert({
        campaign_id: data.campaignId, restaurant_id: data.restaurantId, phone: r.wa, name: r.name,
        status: sent.ok ? "sent" : "failed", error: sent.ok ? "" : sent.error, at: new Date().toISOString(),
      }, { onConflict: "campaign_id,phone" });
    }
    return { results };
  });

/**
 * Tell a guest their order is ready, automatically. Any staff member may
 * trigger it, but only for a guest who said yes on that order, and only with
 * the template the owner chose.
 */
export const sendOrderReadyMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ guestOrderId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { data: order } = await ctx.supabase.from("guest_orders")
      .select("restaurant_id, code, customer_name, customer_phone, whatsapp_opt_in, status").eq("id", data.guestOrderId).maybeSingle();
    const o = order as { restaurant_id: string; code: string; customer_name: string; customer_phone: string; whatsapp_opt_in: boolean; status: string } | null;
    // Only staff who handle guest orders, only to the phone the guest gave on this order, and only once it's ready.
    const role = o ? await roleIn(ctx, o.restaurant_id) : null;
    if (!o || !role || !ORDER_HANDLERS.has(role)) throw new Error("Order not found.");
    if (o.status !== "ready") return { sent: false, reason: "Mark the order ready first." };
    if (!o.whatsapp_opt_in) return { sent: false, reason: "The guest didn't ask for WhatsApp updates." };
    const digits = o.customer_phone.replace(/\D/g, "");
    const to = digits.length === 10 ? `91${digits}` : digits;
    if (!/^[0-9]{11,15}$/.test(to)) return { sent: false, reason: "No WhatsApp number on this order." };
    // Marketing settings aren't readable by staff directly: read them here, after the role check,
    // and only when the outlet's plan includes marketing.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rest } = await supabaseAdmin.from("restaurants").select("marketing, account_id").eq("id", o.restaurant_id).maybeSingle();
    const accountId = (rest as { account_id?: string | null } | null)?.account_id;
    const { data: planned } = accountId ? await supabaseAdmin.rpc("account_feature", { _account: accountId, _feature: "marketing" }) : { data: false };
    const m = (planned ? ((rest as { marketing?: Record<string, unknown> } | null)?.marketing ?? {}) : {}) as { auto?: boolean; readyTemplate?: string; language?: string };
    const keys = whatsappKeys();
    if (!keys || !m.auto || !m.readyTemplate) return { sent: false, reason: "Automatic order updates are off." };
    // A number placed on several orders can't be used to message a stranger repeatedly:
    // at most 3 "order ready" messages per phone per restaurant in 24 hours.
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count: recent } = await supabaseAdmin.from("guest_orders").select("id", { count: "exact", head: true })
      .eq("restaurant_id", o.restaurant_id).eq("customer_phone", o.customer_phone).gte("ready_notified_at", since);
    if ((recent ?? 0) >= 3) return { sent: false, reason: "This number already got several updates today." };
    // One "order ready" message per order: claim it first. The database lets ready_notified_at be
    // set once and never cleared (guard_guest_order_origin), so repeats and races can't resend.
    const { data: claimed } = await ctx.supabase.from("guest_orders").update({ ready_notified_at: new Date().toISOString() })
      .eq("id", data.guestOrderId).is("ready_notified_at", null).select("id");
    if (!claimed?.length) return { sent: false, reason: "The ready message was already sent for this order." };
    const sent = await sendTemplate(keys, { to, template: m.readyTemplate, language: m.language || "en", bodyParams: [o.customer_name.split(/\s+/)[0] || "there", o.code] });
    return sent.ok ? { sent: true, reason: "" } : { sent: false, reason: sent.error };
  });
