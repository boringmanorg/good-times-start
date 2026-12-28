/** Opens the real app on a pretend device, acts on it, and saves a sharp picture after every step. */
import { USER } from "./cloud.mjs";
import fs from "node:fs";

const CLOUD = "https://wxwqandzadyzpnfqrimv.supabase.co";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const KINDS = {
  computer: { width: 1280, height: 800, deviceScaleFactor: 2 },
  tablet: { width: 1024, height: 720, deviceScaleFactor: 2, hasTouch: true },
  phone: { width: 390, height: 780, deviceScaleFactor: 2.5, hasTouch: true, isMobile: true },
};
const PHONE_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36";

export class Device {
  static async open(film, name, kind, path, { role = "owner", signedIn = true } = {}) {
    const d = new Device(); Object.assign(d, { film, name, kind, view: KINDS[kind], n: 0, role });
    const ctx = await film.browser.createBrowserContext(); d.page = await ctx.newPage();
    const p = d.page; await p.setViewport(d.view); if (kind === "phone") await p.setUserAgent(PHONE_UA);
    await p.emulateTimezone("Asia/Kolkata");
    await p.setRequestInterception(true);
    p.on("request", (r) => void d.route(r)); p.on("pageerror", (e) => film.errors.add(`${name}: ${e.message.slice(0, 160)}`));
    const exp = Math.floor(film.now() / 1000) + 9e5;
    const session = { access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER, exp, role: "authenticated" })}.x`, refresh_token: "r", token_type: "bearer", expires_in: 9e5, expires_at: exp, user: { id: USER, email: "demo@demo.pos", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
    await p.evaluateOnNewDocument((s, offset, signed) => {
      if (location.protocol === "about:") return;
      const D = Date; const now = () => D.now() + offset;
      // eslint-disable-next-line no-global-assign
      window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
      try { sessionStorage.setItem("xtsy-launch-shown", "1"); if (signed) localStorage.setItem("sb-wxwqandzadyzpnfqrimv-auth-token", JSON.stringify(s)); localStorage.setItem("xtsy-regression", "1"); localStorage.setItem("xtsy-consent-dismissed", "1"); } catch { /* no storage */ }
      // Realtime that always answers "joined", so the app shows Live.
      window.WebSocket = class extends EventTarget {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        constructor(url) { super(); this.url = url; this.readyState = 0; this.binaryType = "blob"; this.bufferedAmount = 0; setTimeout(() => { this.readyState = 1; const e = new Event("open"); this.onopen?.(e); this.dispatchEvent(e); }, 20); }
        send(raw) {
          let m; try { m = JSON.parse(raw); } catch { return; }
          const arr = Array.isArray(m); const [join_ref, ref, topic, event, payload] = arr ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
          const say = (o) => setTimeout(() => { const e = new MessageEvent("message", { data: JSON.stringify(o) }); this.onmessage?.(e); this.dispatchEvent(e); }, 10);
          if (event === "phx_join") (window.__joined ??= []).push({ say: (o) => say(o), arr, topic, join_ref, binds: payload?.config?.postgres_changes ?? [] });
          const response = event === "phx_join" ? { postgres_changes: (payload?.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 })) } : {};
          const out = { status: "ok", response };
          say(arr ? [join_ref, ref, topic, "phx_reply", out] : { join_ref, ref, topic, event: "phx_reply", payload: out });
        }
        close() { this.readyState = 3; const e = new CloseEvent("close"); this.onclose?.(e); }
      };
      window.print = () => {};
    }, session, film.offset, signedIn);
    film.cloud.sockets.add(d.wake = () => { p.evaluate(() => { window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange"));
      for (const j of window.__joined ?? []) j.binds.forEach((b, i) => { if (b.table === "restaurant_records") return; const payload = { ids: [i + 1], data: { type: b.event === "*" ? "UPDATE" : b.event, schema: "public", table: b.table, commit_timestamp: new Date().toISOString(), columns: [], record: {}, old_record: {}, errors: null } }; j.say(j.arr ? [null, null, j.topic, "postgres_changes", payload] : { topic: j.topic, event: "postgres_changes", payload, ref: null }); }); }).catch(() => {}); });
    await p.goto(`http://localhost:${film.port}${path}`, { waitUntil: "domcontentloaded" });
    await p.addStyleTag({ content: "*{caret-color:transparent!important;scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important}[data-sonner-toaster]{--width:356px}*:focus,*:focus-visible{outline:none!important}html.no-toasts [data-sonner-toaster]{display:none!important}" });
    return d;
  }
  async route(r) {
    const u = new URL(r.url());
    if (u.origin === `http://localhost:${this.film.port}`) {
      if (u.pathname.startsWith("/_serverFn")) return r.respond({ status: 500, contentType: "application/json", body: "{}" });
      if (/update/i.test([...u.searchParams.keys()].join())) return r.respond({ status: 404, body: "" }); // no update check while filming
      return r.continue();
    }
    if (u.origin === CLOUD && u.pathname.startsWith("/rest/")) {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: cors });
      let body; try { body = JSON.parse(r.postData() ?? "null"); } catch { body = null; }
      this.film.cloud.role = this.role;
      const out = this.film.cloud.rest(r.method(), u, r.headers(), body);
      return r.respond({ status: 200, contentType: "application/json", headers: { ...cors, "content-range": Array.isArray(out) ? `0-${out.length}/${out.length}` : "0-0/1" }, body: JSON.stringify(out) });
    }
    if (u.protocol === "data:" || u.protocol === "blob:") return r.continue();
    return r.abort();
  }
  /** The visible element whose words (or label) match; the smallest one wins. */
  async find(what, { nth = 0, timeout = 8000, within } = {}) {
    const end = Date.now() + timeout;
    for (;;) {
      const h = await this.page.evaluateHandle((w, isRe, n, scope) => {
        const root = scope ? document.querySelector(scope) : document; if (!root) return null;
        if (!isRe && /^[.#[]|^(input|textarea|select|button|aside)\b/.test(w)) return [...root.querySelectorAll(w)].filter((e) => e.getClientRects().length)[n] ?? null;
        const re = isRe ? new RegExp(w, "i") : null; const hit = (t) => (re ? re.test(t) : t === w);
        const all = [...root.querySelectorAll("button,a,[role=button],[role=radio],[role=option],[role=tab],[role=menuitem],input,textarea,select,label,h1,h2,h3,p,span,td,th,li,div")].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden") return false; const t = (e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.labels?.[0]?.innerText || e.innerText || "").replace(/\s+/g, " ").trim(); return hit(t); });
        const act = all.filter((e) => e.matches("button,a,[role=button],[role=radio],[role=option],[role=tab],[role=menuitem],input,textarea,select"));
        const list = (act.length ? act : all).sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return n ? x.top - y.top || x.left - y.left : x.width * x.height - y.width * y.height; });
        return list[n] ?? null;
      }, what instanceof RegExp ? what.source : what, what instanceof RegExp, nth, within);
      const el = h.asElement(); if (el) return el;
      if (Date.now() > end) { await this.page.screenshot({ path: `${this.film.dir}/fail.png` }); throw new Error(`${this.name}: can't find ${what}`); }
      await wait(120);
    }
  }
  async settle(ms = 350) { await wait(ms); await this.page.waitForFunction(() => { const t = document.body.innerText.trim(); return t.length > 60 && !/Loading the menu/.test(t); }, { timeout: 6000 }).catch(() => {}); await this.page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})))).catch(() => {}); await wait(60); }
  async box(what, opt) { const el = await this.find(what, opt); const b = await el.boundingBox(); return [b.x, b.y, b.width, b.height]; }
  /** The bill panel on the right (the side menu is an aside too). */
  bill() { return this.page.evaluate(() => { const r = [...document.querySelectorAll("aside")].map((e) => e.getBoundingClientRect()).filter((b) => b.width).sort((a, b) => b.left - a.left)[0]; return [r.x, r.y, r.width, r.height]; }); }
  /** Save the screen as it is now. `focus` names what the camera should move to. */
  async shot(hold = 0.5, focus) {
    this.stale = false; const img = `${this.film.dir}/${this.name}-${String(this.n++).padStart(2, "0")}.jpg`;
    await this.page.screenshot({ path: img, type: "jpeg", quality: 93 });
    const f = focus ? (Array.isArray(focus) && typeof focus[0] === "number" ? focus : focus === "bill" ? await this.bill() : await this.box(focus)) : null;
    this.film.add({ dev: this.name, kind: this.kind, img, hold, focus: f });
  }
  /** Bring it on screen; if that moved the page, or something changed off camera, show the screen again first. */
  async reach(el, quiet) {
    const moved = await el.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top >= 0 && r.bottom <= innerHeight) return false; e.scrollIntoView({ block: "center" }); return true; });
    await wait(80); if (quiet) this.stale = true; else if (moved || this.stale) await this.shot(0.3);
  }
  async tap(what, { hold = 0.55, focus, settle, quiet, ...opt } = {}) {
    const el = await this.find(what, opt); await this.reach(el, quiet);
    const b = await el.boundingBox(); const at = [b.x + b.width / 2, b.y + b.height / 2];
    if (!quiet) this.film.add({ dev: this.name, kind: this.kind, tap: at, box: [b.x, b.y, b.width, b.height] });
    if (this.view.hasTouch) await el.evaluate((e) => e.click()); else await this.page.mouse.click(...at);
    if (!this.view.hasTouch) await this.page.mouse.move(2, 2);
    await this.settle(settle); if (!quiet) await this.shot(hold, focus);
  }
  async type(what, text, { step = 3, hold = 0.4, focus, quiet, ...opt } = {}) {
    const el = await this.find(what, opt); await this.reach(el, quiet); const b = await el.boundingBox();
    if (!quiet) this.film.add({ dev: this.name, kind: this.kind, tap: [b.x + Math.min(b.width / 2, 90), b.y + b.height / 2], box: [b.x, b.y, b.width, b.height] });
    await el.focus();
    for (let i = 0; i < text.length; i += step) { await this.page.keyboard.type(text.slice(i, i + step)); await wait(90); if (!quiet) await this.shot(i + step >= text.length ? hold : 0.12, focus); }
  }
  /** Wait until the menu and the floor have arrived and the app says it is live. */
  async ready(what) { if (what) await this.find(what, { timeout: 20000 }); if (this.kind !== "phone") await this.page.waitForFunction(() => /\bLive\b/.test(document.body.innerText), { timeout: 20000 }).catch(() => {}); await this.page.waitForFunction(() => !/Loading |Finish setting up|to sync|\bSynced\b|Reconnecting/.test(document.body.innerText) && !document.querySelector(".animate-pulse"), { timeout: 15000 }).catch(() => {}); await this.settle(1500); }
  async pick(what, value, { hold = 0.4, focus, ...opt } = {}) { const el = await this.find(what, opt); const b = await el.boundingBox(); this.film.add({ dev: this.name, kind: this.kind, tap: [b.x + b.width / 2, b.y + b.height / 2], box: [b.x, b.y, b.width, b.height] }); await el.select(value); await this.settle(200); await this.shot(hold, focus); }
  async scroll(what, hold = 0.6, focus) { const el = await this.find(what); await el.evaluate((e) => e.scrollIntoView({ block: "center" })); await this.settle(200); await this.shot(hold, focus); }
  /** The kitchen tickets just sent, one per station, as the app saved them: drawn as paper slips over the screen. */
  async slips(hold = 1.8) {
    const all = [...this.film.cloud.records.values()].filter((r) => r.kind === "kot").map((r) => r.payload); const last = all.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a));
    this.film.add({ dev: this.name, kind: this.kind, hold, slips: all.filter((k) => k.kotNo === last.kotNo).map((k) => ({ station: k.station, no: k.kotNo, where: k.tableLabel ?? "Takeaway", lines: k.lines.map((l) => [l.qty, l.name]) })) });
  }
  /** Notices that would cover what the shot is about. */
  async toasts(on) { await this.page.evaluate((v) => document.documentElement.classList.toggle("no-toasts", !v), on); }
  async words() { return (await this.page.evaluate(() => document.body.innerText)).replace(/\n+/g, " | "); }
  async peek(file) { await this.page.screenshot({ path: file, type: "jpeg", quality: 70 }); fs.existsSync(file); }
}
