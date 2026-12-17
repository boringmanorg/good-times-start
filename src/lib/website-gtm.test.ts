import { describe, expect, it } from "vitest";
import { gtmAllowed, installWebsiteGtm, GTM_CONTAINER_ID, GA4_MEASUREMENT_ID } from "./website-gtm";

describe("website GTM", () => {
  it("uses the owner's current GTM container and GA4 stream", () => {
    expect(GTM_CONTAINER_ID).toBe("GTM-NRMG4NHM");
    expect(GA4_MEASUREMENT_ID).toBe("G-LM9XMYZ4LH");
  });
  it("allows public website pages", () => {
    for (const path of ["/", "/homepage", "/restaurant-pos", "/about", "/privacy", "/tab-bistro/menu", "/guides/best-restaurant-pos-india"]) {
      expect(gtmAllowed(path), path).toBe(true);
    }
  });
  it("excludes staff, sign-in, guest and password pages", () => {
    for (const path of ["/restaurant/tables", "/tables", "/restaurant/bill", "/console", "/restaurantpos", "/order/tab-bistro-qr", "/book/tab-bistro-qr", "/set-password"]) {
      expect(gtmAllowed(path), path).toBe(false);
    }
    expect(gtmAllowed("/", "?table=T1")).toBe(false);
    expect(gtmAllowed("/", "?bill=b1")).toBe(false);
  });
  it("sets denied consent before loading once", () => {
    window.history.replaceState({}, "", "/");
    const target = window as Window & { dataLayer?: unknown[] };
    target.dataLayer = [];
    document.getElementById("xtsy-website-gtm")?.remove();
    installWebsiteGtm();
    installWebsiteGtm();
    expect(document.querySelectorAll("#xtsy-website-gtm")).toHaveLength(1);
    expect(Array.from(target.dataLayer[0] as ArrayLike<unknown>)).toEqual([
      "consent", "default", {
        analytics_storage: "denied", ad_storage: "denied",
        ad_user_data: "denied", ad_personalization: "denied",
      },
    ]);
    expect(target.dataLayer[1]).toMatchObject({ event: "gtm.js" });
    expect(Array.from(target.dataLayer[2] as ArrayLike<unknown>)).toEqual(["js", expect.any(Date)]);
    expect(Array.from(target.dataLayer[3] as ArrayLike<unknown>)).toEqual(["config", GA4_MEASUREMENT_ID]);
    expect(document.getElementById("xtsy-website-gtm")).toHaveAttribute("src", `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`);
    document.getElementById("xtsy-website-gtm")?.remove();
    delete target.dataLayer;
    delete (window as Window & { gtag?: unknown }).gtag;
  });
});