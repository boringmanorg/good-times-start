import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** Files in the entry every page downloads. A static cloud import in any of them adds ~60 KB gzipped to the whole website. */
it.each(["src/lib/public-plans.ts", "src/lib/cloud-auth-attacher.ts", "src/routes/__root.tsx", "src/router.tsx", "src/start.ts"])("%s loads the cloud client only on demand", (file) => {
  expect(readFileSync(file, "utf8")).not.toMatch(/^import (?!type).*supabase-(app|js)"/m);
});
