import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const rows = new Map<string, { key: string; value: unknown }>();
  const state = { seq: [] as unknown[], route: null as unknown, extra: null as unknown, claims: [] as string[], refuse: new Set<string>(), device: "dev-a" };
  const answer = (data: unknown) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
    for (const f of ["select", "eq", "maybeSingle"]) q[f] = () => q;
    return q;
  };
  return {
    rows, state,
    client: {
      from: (t: string) => answer(t === "restaurant_number_sequences" ? state.seq : t === "counter_print_routes" ? state.route : state.extra),
      rpc: async (_n: string, a: { _series: string; _number: number }) => {
        if (state.refuse.has(a._series)) return { data: null, error: { message: "Only your own active counter can number bills offline." } };
        state.claims.push(`${a._series}/${a._number}`); return { data: "ok", error: null };
      },
    },
    meta: {
      get: async (k: string) => k === "restaurantId" ? { value: "r" } : rows.get(k),
      put: async (r: { key: string; value: unknown }) => { rows.set(r.key, r); },
      bulkPut: async (l: { key: string; value: unknown }[]) => { for (const r of l) rows.set(r.key, r); },
      delete: async (k: string) => { rows.delete(k); },
    },
  };
});
vi.mock("@/lib/supabase-app", () => ({ supabase: m.client }));
vi.mock("./terminal-actions", () => ({ getDeviceId: async () => m.state.device }));
vi.mock("./db", () => ({ getSettings: async () => ({ name: "" }), getDb: () => ({ meta: m.meta, transaction: async (_a: string, _b: unknown, work: () => Promise<unknown>) => work() }) }));

import { allocateRestaurantNumber, flushOfflineClaims, refreshNumberingState } from "./restaurant-numbering";
import { counterPromptSnoozed, NEVER, snoozeCounterPrompt } from "./counter-prompt";
import { shortBillNo } from "./bill-numbering";

const net = (onLine: boolean) => vi.stubGlobal("navigator", { onLine });
beforeEach(() => { m.rows.clear(); Object.assign(m.state, { seq: [{ series: "POS", last_sequence: 377 }, { series: "KOT", last_sequence: 1032 }], route: { device_id: "dev-a" }, extra: null, claims: [], device: "dev-a" }); m.state.refuse.clear(); net(true); });

describe("several counters without internet", () => {
  it("continues POS and KOT on the main counter", async () => {
    await refreshNumberingState(); net(false);
    expect(await allocateRestaurantNumber("POS", "a")).toBe("POS/0378");
    expect(await allocateRestaurantNumber("POS", "a")).toBe("POS/0378");
    expect(await allocateRestaurantNumber("KOT", "k")).toBe("KOT/1033");
  });
  it("gives an extra counter its own series, never the main counter's next number", async () => {
    m.state.device = "dev-b"; m.state.extra = { counter_no: 2 };
    await refreshNumberingState(); net(false);
    expect(await allocateRestaurantNumber("POS", "a")).toBe("POS-C2/0001");
    expect(await allocateRestaurantNumber("POS", "b")).toBe("POS-C2/0002");
    net(true); await flushOfflineClaims();
    expect(m.state.claims).toEqual(["POS-C2/1", "POS-C2/2"]);
  });
  it("carries on its own series where the cloud left it", async () => {
    m.state.device = "dev-b"; m.state.extra = { counter_no: 2 }; m.state.seq.push({ series: "POS-C2", last_sequence: 8 });
    await refreshNumberingState(); net(false);
    expect(await allocateRestaurantNumber("POS", "a")).toBe("POS-C2/0009");
  });
  it("still refuses a device that is no counter", async () => {
    m.state.device = "dev-c";
    await refreshNumberingState(); net(false);
    await expect(allocateRestaurantNumber("POS", "a")).rejects.toThrow(/isn't set up as a counter/);
  });
  it("confirms the other series when one is refused", async () => {
    await refreshNumberingState(); net(false);
    await allocateRestaurantNumber("POS", "a"); await allocateRestaurantNumber("KOT", "k");
    net(true); m.state.refuse.add("POS");
    await expect(flushOfflineClaims()).rejects.toThrow(/POS numbers/);
    expect(m.state.claims).toEqual(["KOT/1033"]);
  });
});

it("asks again after Not now, never after Not a counter, per restaurant", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  expect(counterPromptSnoozed("r", 0)).toBe(false);
  snoozeCounterPrompt("r", 1000, 0);
  expect(counterPromptSnoozed("r", 999)).toBe(true);
  expect(counterPromptSnoozed("r", 1001)).toBe(false);
  snoozeCounterPrompt("r", NEVER);
  expect(counterPromptSnoozed("r", 1e15)).toBe(true);
  expect(counterPromptSnoozed("other", 0)).toBe(false);
  vi.unstubAllGlobals();
});
it("keeps the counter in the short bill number", () => {
  expect(shortBillNo({ billNo: "POS/0378" })).toBe("0378");
  expect(shortBillNo({ billNo: "POS-C2/0001" })).toBe("C2-0001");
});
