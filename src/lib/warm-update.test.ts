import { afterEach, expect, it, vi } from "vitest";
import { checkForAppUpdate, warmAppUpdate } from "./app-update";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const page = '<script src="/assets/index-new1.js"></script><link href="/assets/tables-new2.js">';
const online = (controller: object | null) => vi.stubGlobal("navigator", { onLine: true, serviceWorker: { controller, getRegistration: async () => undefined } });

it("downloads the new version's files before switching to it", async () => {
  online({});
  document.head.innerHTML = '<script src="/assets/index-old.js"></script>';
  const fetched: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { fetched.push(String(u)); return { ok: true, text: async () => page }; }));
  expect(await checkForAppUpdate()).toBe(true);
  await warmAppUpdate();
  expect(fetched.slice(1).sort()).toEqual(["/assets/index-new1.js", "/assets/tables-new2.js"]);
});

it("never holds the update back when a file hangs or fails", async () => {
  online({});
  document.head.innerHTML = '<script src="/assets/index-old.js"></script>';
  vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { if (String(u).startsWith("/assets/")) return new Promise(() => undefined); return { ok: true, text: async () => page }; }));
  await checkForAppUpdate();
  await expect(warmAppUpdate(20)).resolves.toBeUndefined();
});
