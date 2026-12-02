#!/usr/bin/env node
// Post-deploy smoke test: public pages and media must carry the expected cache headers,
// while guest ordering, staff screens, sign-in, API and the service worker stay uncached.
// Usage: node scripts/smoke-cache.mjs [baseUrl]   (default https://www.posbyxtsy.club)
const BASE = (process.argv[2] || process.env.SMOKE_BASE_URL || "https://www.posbyxtsy.club").replace(/\/$/, "");
const PAGE = "s-maxage=300";
const MEDIA = "max-age=86400";
// Hashed /assets/ files must keep exactly this policy; anything weaker fails the deploy check.
const IMMUTABLE = ["public", "max-age=31536000", "immutable"];
const isImmutable = (cc) => { const parts = cc.toLowerCase().split(",").map((p) => p.trim()); return IMMUTABLE.every((d) => parts.includes(d)); };
// Each hashed media type must be served with its real content type, or browsers refuse to play/show it.
const MEDIA_TYPES = { mp4: "video/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const typeOk = (path, ct) => ct.toLowerCase().split(";")[0].trim() === MEDIA_TYPES[path.split(".").pop().toLowerCase()];
const section = (t) => console.log(`\n== ${t} ==`);

const cached = [
  ["/homepage", PAGE], ["/restaurant-pos", PAGE], ["/hostel-pos", PAGE], ["/hotel-pos", PAGE],
  ["/resort-pos", PAGE], ["/tourism-pos", PAGE], ["/privacy", PAGE], ["/terms", PAGE],
  ["/refunds", PAGE], ["/tab-bistro", PAGE], ["/og-xtsy-pos.png", MEDIA], ["/favicon.png", MEDIA],
];
const uncached = [
  "/order/tab-bistro", "/book/tab-bistro", "/restaurant/tables", "/dashboard", "/settings",
  "/hostel/dashboard", "/front-desk", "/restaurantpos", "/hostelpos", "/console", "/sw.js",
];

const isPublic = (cc) => /\bpublic\b/.test(cc) && /(s-)?max-age=[1-9]/.test(cc);
let failed = 0;
const report = (ok, path, msg) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${path}  ${msg}`); };

async function get(path) {
  const res = await fetch(BASE + path, { redirect: "follow", headers: { "user-agent": "xtsy-cache-smoke" } });
  await res.arrayBuffer().catch(() => {});
  return { status: res.status, cc: res.headers.get("cache-control") || "(none)", ct: res.headers.get("content-type") || "(none)" };
}

section("Public pages and root media");
for (const [path, want] of cached) {
  try { const { status, cc } = await get(path);
    report(status === 200 && cc.includes(want) && isPublic(cc), path, `${status} cache-control: ${cc} (want ${want})`);
  } catch (e) { report(false, path, String(e)); }
}
section("Must stay uncached");
for (const path of uncached) {
  try { const { status, cc } = await get(path);
    report(!isPublic(cc), path, `${status} cache-control: ${cc} (want not publicly cached)`);
  } catch (e) { report(false, path, String(e)); }
}
section(`Hashed media (want ${IMMUTABLE.join(", ")} and the right content type)`);
// Website media (demo videos, posters, screenshots) is bundled with hashed /assets/ names.
for (const page of ["/homepage", "/hostel-pos"]) {
  try {
    const html = await (await fetch(BASE + page)).text();
    const media = [...new Set(html.match(/\/assets\/[^"' ?]+\.(?:mp4|jpg|jpeg|png|webp)/g) || [])];
    if (!media.length) report(false, `${page} media`, "no hashed media found");
    for (const m of media) { const { status, cc, ct } = await get(m);
      report(status === 200 && isImmutable(cc), m, `${status} cache-control: ${cc}`);
      report(status === 200 && typeOk(m, ct), m, `content-type: ${ct} (want ${MEDIA_TYPES[m.split(".").pop().toLowerCase()]})`); }
  } catch (e) { report(false, `${page} media`, String(e)); }
}
section("Hashed scripts and styles");
// One hashed static asset from the home page should be immutable.
try {
  const html = await (await fetch(BASE + "/homepage")).text();
  const asset = html.match(/\/assets\/[^"' ]+\.(?:js|css)/)?.[0];
  if (!asset) report(false, "/assets/*", "no hashed asset found in /homepage");
  else { const { status, cc } = await get(asset);
    report(status === 200 && isImmutable(cc), asset, `${status} cache-control: ${cc} (want ${IMMUTABLE.join(", ")})`); }
} catch (e) { report(false, "/assets/*", String(e)); }

console.log(failed ? `\n${failed} check(s) failed against ${BASE}` : `\nAll cache checks passed against ${BASE}`);
process.exit(failed ? 1 : 0);
