/**
 * Super admin: rules for onboarding a new outlet. Pure, tested.
 *
 * Every outlet runs the same software; the business model is recorded so the
 * console reads like the business does ("TAB Bistro — Fine Dine, Shillong")
 * and so model-specific features can key off it later.
 */

import { OUTLET_MODELS, isOutletModel, modelProfile, type OutletModel } from "./outlet-model";

/** Business models an outlet can run (outlet-model.ts); "fine_dine" and "hotel" are older values. */
export type BusinessModel = OutletModel;
export const BUSINESS_MODELS: { v: BusinessModel; l: string }[] = OUTLET_MODELS.map((m) => ({ v: m.id, l: m.label }));
export const isBusinessModel = isOutletModel;
export const modelLabel = (v: string | null | undefined): string => (v ? modelProfile(v).label : "");

/** Plans an outlet can be onboarded on. The owner plan and legacy catalogue entries are not offered. */
export const ONBOARDING_PLANS = ["basic", "pro"] as const;
export type OnboardingPlan = (typeof ONBOARDING_PLANS)[number];
export const isOnboardingPlan = (v: string): v is OnboardingPlan => (ONBOARDING_PLANS as readonly string[]).includes(v);

/** Only Restaurant POS is onboarded (3 Dec 2026): Basic or Pro. Hostel POS is a website-only pilot. */
export const onboardingPlansFor = (_product?: string): readonly string[] => ONBOARDING_PLANS;
export const planFitsProduct = (planId: string, _product?: string): boolean => isOnboardingPlan(planId);

/** The QR address as stored: trimmed, lower case; empty means none yet. */
export const cleanSlug = (text: string) => text.trim().toLowerCase();

/** Why this QR address can't be used, or null. Empty is fine — it can be set later. */
export function slugProblem(text: string): string | null {
  const s = cleanSlug(text);
  if (!s) return null;
  if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(s)) return "The QR address can use 3-40 lower-case letters, digits and dashes.";
  return null;
}

/** Why this outlet name can't be used, or null. */
export function nameProblem(text: string): string | null {
  const n = text.trim();
  if (n.length < 2) return "Give the outlet a name.";
  if (n.length > 60) return "Keep the name under 60 characters.";
  return null;
}
