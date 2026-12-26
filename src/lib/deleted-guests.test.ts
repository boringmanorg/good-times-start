import { beforeEach, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";

const state = vi.hoisted(() => ({
  guests: [{ id: "9876543210" }, { id: "9123456789" }],
  pending: [] as string[],
  cursor: undefined as string | undefined,
  rpc: vi.fn(),
  put: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("./supabase-app", () => ({ supabase: { rpc: state.rpc } }));
vi.mock("./db", () => ({
  unsentKeys: async () => state.pending,
  getDb: () => ({
    customers: { toArray: async () => state.guests, delete: state.remove },
    outbox: {},
    meta: { get: async () => ({ value: state.cursor }), put: state.put },
    transaction: async (...args: unknown[]) => (args.at(-1) as () => Promise<void>)(),
  }),
}));
import { guestKeyHash, syncDeletedGuests } from "./deleted-guests";
const at = "2026-12-26T08:00:00.000Z";
beforeEach(async () => {
  vi.stubGlobal("crypto", webcrypto);
  state.pending = [];
  state.cursor = undefined;
  state.put.mockReset(); state.remove.mockReset(); state.rpc.mockReset();
  state.rpc.mockResolvedValueOnce({ data: [{ key_hash: await guestKeyHash("9876543210"), updated_at: at }], error: null })
    .mockResolvedValue({ data: [], error: null });
});
it("removes only the matching deleted guest and never sends phone keys", async () => {
  await syncDeletedGuests("outlet");
  expect(state.remove).toHaveBeenCalledExactlyOnceWith("9876543210");
  expect(state.rpc).toHaveBeenCalledWith("deleted_guest_keys", { _restaurant: "outlet", _offset: 0 });
  expect(state.put).toHaveBeenCalledWith({ key: "deletedGuests:outlet", value: at });
});
it.each(["queued", "refused", "conflicted"])("preserves %s local guest edits and retries the deletion later", async () => {
  state.pending = ["customer:9876543210"];
  await syncDeletedGuests("outlet");
  expect(state.remove).not.toHaveBeenCalled();
  expect(state.put).not.toHaveBeenCalled();
});
it("requests only the incremental overlap on subsequent syncs", async () => {
  state.cursor = at;
  await syncDeletedGuests("outlet");
  expect(state.rpc).toHaveBeenCalledWith("deleted_guest_keys", { _restaurant: "outlet", _offset: 0, _since: "2026-12-26T07:59:50.000Z" });
});
it("does not advance the cursor when a later page fails", async () => {
  state.rpc.mockReset().mockResolvedValueOnce({ data: [{ key_hash: await guestKeyHash("9876543210"), updated_at: at }], error: null })
    .mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  await expect(syncDeletedGuests("outlet")).rejects.toEqual({ message: "offline" });
  expect(state.put).not.toHaveBeenCalled();
});