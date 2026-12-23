import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  keys: [] as string[],
  clearLedger: vi.fn(async () => undefined),
  clearDayCloses: vi.fn(async () => undefined),
}));
vi.mock("./db", () => ({
  unsentKeys: async () => dbMock.keys,
  getDb: () => ({
    ledger: { clear: dbMock.clearLedger },
    dayCloses: { clear: dbMock.clearDayCloses },
    transaction: async (_mode: string, _tables: unknown[], work: () => Promise<void>) => work(),
  }),
}));

import { preparePrivateCache, privateCacheProblem, PrivateCacheError } from "./private-local-data";

beforeEach(() => {
  dbMock.keys = [];
  dbMock.clearLedger.mockClear();
  dbMock.clearDayCloses.mockClear();
});

describe("private accounts cache", () => {
  it("clears synced accounts and day-close copies before a non-admin uses the device", async () => {
    await preparePrivateCache("cashier");
    expect(dbMock.clearLedger).toHaveBeenCalledOnce();
    expect(dbMock.clearDayCloses).toHaveBeenCalledOnce();
  });

  it("keeps an admin's working copy", async () => {
    await preparePrivateCache("owner");
    await preparePrivateCache("manager");
    expect(dbMock.clearLedger).not.toHaveBeenCalled();
  });

  it("refuses the role change instead of deleting unsent accounts records", async () => {
    dbMock.keys = ["ledger:entry-1", "order:bill-1"];
    expect(privateCacheProblem("cashier", dbMock.keys)).toContain("1 unsent accounts record");
    await expect(preparePrivateCache("cashier")).rejects.toBeInstanceOf(PrivateCacheError);
    expect(dbMock.clearLedger).not.toHaveBeenCalled();
    expect(dbMock.clearDayCloses).not.toHaveBeenCalled();
  });

  it("does not mistake a queued bill or kitchen ticket for private accounts work", () => {
    expect(privateCacheProblem("cashier", ["order:bill-1", "kot:kot-1"])).toBeNull();
    expect(privateCacheProblem("owner", ["ledger:entry-1"])).toBeNull();
  });
});
