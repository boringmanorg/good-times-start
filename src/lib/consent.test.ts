import { beforeEach, describe, expect, it, vi } from "vitest";
import { canTrack, needsAnswer, onConsentChange, readChoice, saveChoices } from "./consent";

describe("website consent choices", () => {
  beforeEach(() => {
    localStorage.clear();
    (window as Window & { consentAskEverywhere?: boolean }).consentAskEverywhere = true;
    (window as Window & { gtag?: unknown }).gtag = vi.fn();
    Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: false });
  });
  it("requires a choice before granting either purpose", async () => {
    expect(await needsAnswer(["analytics", "advertising"])).toBe(true);
    expect(await canTrack("analytics")).toBe(false);
    expect(await canTrack("advertising")).toBe(false);
  });
  it("keeps analytics and advertising independent", async () => {
    saveChoices({ analytics: "granted", advertising: "denied" });
    expect(await canTrack("analytics")).toBe(true);
    expect(await canTrack("advertising")).toBe(false);
    expect(await needsAnswer(["analytics", "advertising"])).toBe(false);
  });
  it("refusal grants neither purpose and survives a reread", async () => {
    saveChoices({ analytics: "denied", advertising: "denied" });
    expect(readChoice("analytics")).toBe("denied");
    expect(await canTrack("advertising")).toBe(false);
  });
  it("browser privacy control overrides acceptance", async () => {
    saveChoices({ analytics: "granted", advertising: "granted" });
    Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
    expect(await canTrack("analytics")).toBe(false);
    expect(await canTrack("advertising")).toBe(false);
    expect(await needsAnswer(["analytics", "advertising"])).toBe(false);
  });
  it("applies a refusal changed in another tab", () => {
    const listener = vi.fn();
    const unsubscribe = onConsentChange(listener);
    localStorage.setItem("cookie_consent_analytics", JSON.stringify({ choice: "denied", at: Date.now() }));
    window.dispatchEvent(new StorageEvent("storage", { key: "cookie_consent_analytics" }));
    expect(listener).toHaveBeenCalledOnce();
    expect(readChoice("analytics")).toBe("denied");
    expect((window as Window & { gtag?: unknown }).gtag).toHaveBeenCalledWith("consent", "update", { analytics_storage: "denied" });
    unsubscribe();
  });
});