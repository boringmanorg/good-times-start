/**
 * Records the demo films' steps: node record.mjs <film> [...]. Needs the built app on DEMO_PORT
 * (default 4555), DEMO_BILLING (src/lib/billing.ts bundled to one file) and puppeteer-core (DEMO_PUPPETEER).
 * The live cloud is never contacted: see cloud.mjs. compose.py turns the steps into the videos.
 */
import fs from "node:fs";
import { FakeCloud } from "./cloud.mjs";
import { Device } from "./device.mjs";
import { kot } from "./seed.mjs";
import * as outlets from "./outlets.mjs";
import { FILMS } from "./films.mjs";

const { default: puppeteer } = await import(process.env.DEMO_PUPPETEER ?? "puppeteer-core");
const OUT = process.env.DEMO_OUT ?? "/tmp/demos";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox", "--no-proxy-server", "--force-color-profile=srgb"] });
for (const key of process.argv.slice(2)) {
  const def = FILMS[key]; const dir = `${OUT}/${key}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  // Each outlet is filmed at its own busy hour (India time) on a made-up Saturday.
  const at = Date.parse(`2027-01-16T${def.time}:00+05:30`); const offset = at - Date.now();
  const film = { dir, port: Number(process.env.DEMO_PORT ?? 4555), browser, offset, now: () => Date.now() + offset, errors: new Set(), steps: [], add(s) { this.steps.push(s); }, say(text, sub) { this.steps.push({ say: text, sub }); }, on: (...a) => Device.open(film, ...a) };
  const outlet = outlets[def.outlet](film.now()); let n = outlet.lastKot - 8;
  outlet.lastBill = Math.max(outlet.lastBill, ...outlet.records.order.map((o) => Number(o.billNo.slice(4)) || 0));
  outlet.settings = { updatedAt: 1, ...outlet.settings }; outlet.records.kot = outlet.records.order.filter((o) => o.status === "held").flatMap((o) => kot(o, ++n)); film.cloud = new FakeCloud(outlet, film.now); film.outlet = outlet;
  try { await def.play(film); } catch (e) { console.error(key, e.message); }
  fs.writeFileSync(`${dir}/steps.json`, JSON.stringify({ key, title: def.title, line: def.line, chips: def.chips, plan: def.plan, accent: def.accent, scene: def.scene, name: outlet.name, steps: film.steps }, null, 1));
  console.log(key, film.steps.filter((s) => s.img).length, "pictures", [...film.errors], [...film.cloud.log].join(", "));
}
await browser.close();
