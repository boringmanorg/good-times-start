import { describe, expect, it } from "vitest";
import { cleanMapLink, isGoogleMapsUrl, mapPinUrl, splitMapPin, withMapPin } from "./guest-order-logic";

describe("delivery map links are Google Maps only", () => {
  it("accepts Google Maps addresses", () => {
    for (const url of [
      mapPinUrl(25.6025457, 91.9448902),
      "https://maps.app.goo.gl/UnP9PfbSJdafMFMM6",
      "https://goo.gl/maps/abc123",
      "https://www.google.com/maps/place/Shillong/@25.57,91.88,13z",
      "https://www.google.co.in/maps?q=25.6,91.9",
      "https://maps.google.com/?q=25.602546,91.944890",
    ]) expect(isGoogleMapsUrl(url), url).toBe(true);
  });

  it("refuses look-alikes and other sites", () => {
    for (const url of [
      "https://google.evil.com/maps/x",
      "https://google.attacker.com/maps",
      "https://maps.google.com.evil.io/?q=1,2",
      "https://evil.com/maps.app.goo.gl/x",
      "https://goo.gl/xyz",
      "https://www.google.com/search?q=maps",
      "javascript:alert(1)",
      "https://user@maps.google.com/?q=1,2",
      "https://maps.google.com:8443/?q=1,2",
      "not a link",
    ]) expect(isGoogleMapsUrl(url), url).toBe(false);
  });

  it("cleanMapLink takes a real Maps link out of shared text, nothing else", () => {
    expect(cleanMapLink("Here: https://maps.app.goo.gl/UnP9PfbSJdafMFMM6")).toBe("https://maps.app.goo.gl/UnP9PfbSJdafMFMM6");
    expect(cleanMapLink("https://google.evil.com/maps/x")).toBeNull();
  });

  it("staff only get a link for a real Maps pin; anything else stays as text", () => {
    const good = withMapPin("House 4, Mawdiangdiang", mapPinUrl(25.6, 91.9));
    expect(splitMapPin(good)).toEqual({ address: "House 4, Mawdiangdiang", pin: mapPinUrl(25.6, 91.9) });
    const bad = "House 4\nMap: https://phish.example/login";
    expect(splitMapPin(bad)).toEqual({ address: bad, pin: null });
    const reportedAttack = "House 4\nMap: https://google.attacker.com/maps";
    expect(splitMapPin(reportedAttack)).toEqual({ address: reportedAttack, pin: null });
    expect(splitMapPin("No pin here")).toEqual({ address: "No pin here", pin: null });
  });
});
