import { describe, expect, it } from "vitest";
import {
  BUSINESS_MODELS, ONBOARDING_PLANS, cleanSlug, isBusinessModel, isOnboardingPlan,
  modelLabel, nameProblem, slugProblem,
} from "./platform-restaurant-logic";

describe("onboarding a new outlet", () => {
  it("offers the owner's eight business models (11 Dec 2026)", () => {
    expect(BUSINESS_MODELS.map((m) => m.v)).toEqual(["restaurant", "cafe", "cloud_kitchen", "bar", "hotel_restaurant", "hotel_cafe", "hostel_restaurant", "hostel_cafe"]);
    expect(isBusinessModel("hostel")).toBe(false);
    expect(isBusinessModel("cloud_kitchen")).toBe(true);
    expect(isBusinessModel("fine_dine")).toBe(false); // older value: reads as Restaurant, not offered
    expect(modelLabel("fine_dine")).toBe("Restaurant");
    expect(modelLabel("hostel_cafe")).toBe("Hostel + Café");
    expect(modelLabel(null)).toBe("");
  });

  it("onboards only onto Basic and Pro", () => {
    expect([...ONBOARDING_PLANS]).toEqual(["basic", "pro"]);
    expect(isOnboardingPlan("pro_lite")).toBe(false);
    for (const hidden of ["owner", "trial", "starter", "growth", "chain"]) {
      expect(isOnboardingPlan(hidden)).toBe(false);
    }
  });

  it("checks the outlet name", () => {
    expect(nameProblem("TAB Bistro by XTSY")).toBeNull();
    expect(nameProblem(" A ")).toMatch(/name/i);
    expect(nameProblem("x".repeat(61))).toMatch(/60/);
  });

  it("checks the QR address, and allows none yet", () => {
    expect(slugProblem("")).toBeNull();
    expect(slugProblem("  ")).toBeNull();
    expect(slugProblem("tab-bistro-qr")).toBeNull();
    expect(slugProblem("ab")).toMatch(/3-40/);
    expect(slugProblem("Tab_Bistro")).toMatch(/3-40/);
    expect(slugProblem("-leading")).toMatch(/3-40/);
    expect(cleanSlug("  TAB-Bistro  ")).toBe("tab-bistro");
  });
});

import { onboardingPlansFor } from "./platform-restaurant-logic";
describe("stay products", () => {
  it("are onboarded only on the pilot plan, never the restaurant price list", () => {
    expect(onboardingPlansFor("hostel_pos")).toEqual(["basic", "pro"]);
    expect(onboardingPlansFor("restaurant_pos")).toEqual(["basic", "pro"]);
    expect(onboardingPlansFor(undefined)).toContain("basic");
  });
});
