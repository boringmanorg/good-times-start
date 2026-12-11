/**
 * Server only. Super admin onboarding of a new outlet: account, restaurant and the
 * owner's login in one pass, with the service role. Every caller goes through
 * superAdminFromToken first (see platform-restaurants.functions.ts).
 */
import { supabaseAdmin } from "@/lib/cloud-admin.server";
import { createLogin } from "./logins.server";
import { cleanEmail } from "@/lib/platform-login-logic";
import { isProductId, type ProductId } from "@/lib/products";
import { cleanSlug, isBusinessModel, nameProblem, planFitsProduct, slugProblem, type BusinessModel } from "@/lib/platform-restaurant-logic";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const admin = () => supabaseAdmin as unknown as { from: (t: string) => any };

export interface OnboardRestaurant {
  name: string;
  model: string;
  slug: string;
  city: string;
  plan: string;
  billingPhone: string;
  billingEmail: string;
  ownerEmail: string;
  ownerName: string;
  /** XTSY product (products.ts); none means Restaurant POS. */
  product?: string | undefined;
}

export interface Onboarded { restaurantId: string; accountId: string; ownerUserId: string; ownerEmail: string }

/**
 * The new outlet starts on a 14-day trial of the chosen plan; the first payment the
 * super admin records (Renewal and payment) makes it active. The business model is
 * kept in restaurants.branding.model.
 */
export async function onboardRestaurant(by: string, input: OnboardRestaurant): Promise<Onboarded> {
  const name = input.name.trim();
  const slug = cleanSlug(input.slug);
  const problem = nameProblem(name) ?? slugProblem(slug)
    ?? (isBusinessModel(input.model) ? null : "Choose the business model.")
    ?? (planFitsProduct(input.plan, input.product) ? null : "Choose a plan.")
    ?? (input.product === undefined || isProductId(input.product) ? null : "Choose the product.");
  if (problem) throw new Error(problem);
  const model = input.model as BusinessModel;
  const product: ProductId = isProductId(input.product) ? input.product : "restaurant_pos";

  if (slug) {
    const { data: taken } = await admin().from("restaurants").select("id").eq("slug", slug).maybeSingle();
    if (taken) throw new Error("Another restaurant already uses that QR address.");
  }

  const { data: account, error: aErr } = await admin().from("accounts").insert({
    name,
    plan_id: input.plan,
    // Stay properties start on the complimentary pilot plan; restaurants on a 14-day trial.
    status: "trialing",
    billing_phone: input.billingPhone.trim().slice(0, 20),
    billing_email: cleanEmail(input.billingEmail).slice(0, 120),
    notes: "",
    // A stay property gets the front desk (PMS by XTSY); no plan carries it yet.
  }).select("id").single();
  if (aErr || !account) throw new Error(`Couldn't create the account: ${aErr?.message ?? "unknown error"}`);
  const accountId = (account as { id: string }).id;

  const { data: rest, error: rErr } = await admin().from("restaurants").insert({
    name,
    slug: slug || null,
    city: input.city.trim().slice(0, 80),
    account_id: accountId,
    branding: { model, product },
  }).select("id").single();
  if (rErr || !rest) {
    await admin().from("accounts").delete().eq("id", accountId);
    throw new Error(`Couldn't create the restaurant: ${rErr?.message ?? "unknown error"}`);
  }
  const restaurantId = (rest as { id: string }).id;

  let owner: { userId: string; email: string };
  try {
    owner = await createLogin(by, {
      restaurantId,
      email: input.ownerEmail,
      role: "owner",
      displayName: input.ownerName,
    });
  } catch (failure) {
    // Leave nothing half-made: a failed owner login removes the shell again.
    await admin().from("restaurants").delete().eq("id", restaurantId);
    await admin().from("accounts").delete().eq("id", accountId);
    throw failure;
  }

  await admin().from("accounts").update({ owner_id: owner.userId }).eq("id", accountId);
  await admin().from("account_events").insert({
    account_id: accountId,
    kind: "onboarded",
    detail: { restaurant: restaurantId, model, product, plan: input.plan, owner: owner.email },
    by_user: by,
  });
  return { restaurantId, accountId, ownerUserId: owner.userId, ownerEmail: owner.email };
}

/**
 * Super admin only: change the business model an outlet runs (outlet-model.ts). The apps follow it
 * on their next sign-in check; the cloud keeps owners from changing it (guard_outlet_model).
 */
export async function setOutletModel(by: string, restaurantId: string, model: string): Promise<void> {
  if (!isBusinessModel(model)) throw new Error("Choose a business model.");
  const { data: r, error } = await admin().from("restaurants").select("id, account_id, branding").eq("id", restaurantId).maybeSingle();
  if (error || !r) throw new Error("Outlet not found.");
  const branding = (r.branding && typeof r.branding === "object" ? r.branding : {}) as Record<string, unknown>;
  const from = typeof branding["model"] === "string" ? branding["model"] : "";
  if (from === model) return;
  const { error: uErr } = await admin().from("restaurants").update({ branding: { ...branding, model } }).eq("id", restaurantId);
  if (uErr) throw new Error(uErr.message);
  if (r.account_id) await admin().from("account_events").insert({ account_id: r.account_id, kind: "model_changed", by_user: by, detail: { restaurant: restaurantId, from, to: model } });
}

/**
 * restaurant id → business model and XTSY product, for the console (platform_restaurants predates
 * both). Both live in restaurants.branding; no product means Restaurant POS (see products.ts).
 */
export async function restaurantModels(): Promise<Record<string, { model: string; product: string }>> {
  const { data } = await admin().from("restaurants").select("id, branding");
  const out: Record<string, { model: string; product: string }> = {};
  for (const r of (data ?? []) as { id: string; branding: { model?: string; product?: string } | null }[]) {
    out[r.id] = { model: r.branding?.model ?? "", product: r.branding?.product ?? "" };
  }
  return out;
}
