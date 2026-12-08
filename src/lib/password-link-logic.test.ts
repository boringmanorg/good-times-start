import { describe, expect, it } from "vitest";
import { LINK_MINUTES, linkState, passwordLinkUrl, readPasswordLink, savedLinkFrom } from "./password-link-logic";

const user = "66c66ac4-efce-492b-b709-1c2b38d9cd78";
const secret = "A".repeat(43);

describe("one-time password links", () => {
  it("carries the user and secret after the # and reads them back", () => {
    const url = passwordLinkUrl("https://www.posbyxtsy.club/", user, secret);
    expect(url).toBe(`https://www.posbyxtsy.club/set-password#u=${user}&t=${secret}`);
    expect(readPasswordLink(new URL(url).hash)).toEqual({ userId: user, secret });
  });
  it("refuses a malformed link", () => {
    expect(readPasswordLink("")).toBeNull();
    expect(readPasswordLink(`#u=${user}&t=short`)).toBeNull();
    expect(readPasswordLink(`#u=not-a-user&t=${secret}`)).toBeNull();
  });
  it("lasts one hour", () => { expect(LINK_MINUTES).toBe(60); });
  it("works only with the matching secret, before it expires", () => {
    const saved = { h: "abc", exp: 1_000 };
    expect(linkState(saved, "abc", 999)).toBe("ok");
    expect(linkState(saved, "abc", 1_001)).toBe("expired");
    expect(linkState(saved, "abd", 999)).toBe("invalid");
  });
  it("is dead once used (nothing saved) or replaced by a newer link", () => {
    expect(linkState(null, "abc", 0)).toBe("invalid");
    expect(linkState({ h: "newer", exp: 1_000 }, "abc", 0)).toBe("invalid");
    expect(savedLinkFrom(undefined)).toBeNull();
    expect(savedLinkFrom({ h: "x" })).toBeNull();
  });
});
