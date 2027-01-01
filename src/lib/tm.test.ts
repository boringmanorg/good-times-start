import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { plain } from "./slip";
import { tm } from "./tm";

describe("the trademark sign after XTSY", () => {
  it("marks each XTSY once and leaves the legal name, addresses and handles alone", () => {
    expect(tm(tm("TAB Bistro by XTSY"))).toBe("TAB Bistro by XTSY™");
    for (const s of ["XTSY Ventures Private Limited", "www.xtsy.one", "@posbyxtsy"]) expect(tm(s)).toBe(s);
    expect(tm(null)).toBeNull();
  });
  it("prints as (TM) on thermal paper", () => expect(plain("XTSY™ POS")).toBe("XTSY(TM) POS"));
  it("never shows the registered sign while the applications are pending (Trade Marks Act, s.107)", () => {
    const sign = String.fromCharCode(0xae);
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.filter((f) => readFileSync(`src/${f}`, "utf8").includes(sign))).toEqual([]);
  });
});
