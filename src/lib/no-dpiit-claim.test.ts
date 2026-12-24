import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/** Owner, 25 Dec 2026: the website makes no DPIIT claim. */
it("makes no DPIIT claim anywhere in the app or website", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|tsx|css)$/.test(f) && !f.includes("no-dpiit-claim"));
  expect(files.filter((f) => /DPIIT|recogni[sz]ed start-?up/i.test(readFileSync(join("src", f), "utf8")))).toEqual([]);
});
