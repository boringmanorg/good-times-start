import { describe, expect, it, vi } from "vitest";
import { requireTabMenuAccess } from "./tab-menu-access.server";

function clientFor(rows: { role: string; restaurants: { slug: string } | null }[] | null, error: unknown = null) {
  const limit = vi.fn().mockResolvedValue({ data: rows, error });
  const eq = vi.fn().mockReturnValue({ limit });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const client = { from } as unknown as Parameters<typeof requireTabMenuAccess>[0];
  return { client, from, eq };
}

describe("private TAB Bistro menu import", () => {
  it.each(["owner", "manager"])("allows the outlet's confirmed %s", async (role) => {
    const { client, eq } = clientFor([{ role, restaurants: { slug: "tab-bistro" } }]);
    await expect(requireTabMenuAccess(client, "actual-user")).resolves.toBeUndefined();
    expect(eq).toHaveBeenCalledWith("user_id", "actual-user");
  });
  it.each(["cashier", "captain", "kitchen", "unknown"])("refuses %s access to private recipes", async (role) => {
    const { client } = clientFor([{ role, restaurants: { slug: "tab-bistro" } }]);
    await expect(requireTabMenuAccess(client, "staff")).rejects.toThrow("Only the TAB Bistro");
  });
  it("refuses an owner of another outlet", async () => {
    const { client } = clientFor([{ role: "owner", restaurants: { slug: "competitor" } }]);
    await expect(requireTabMenuAccess(client, "other-owner")).rejects.toThrow("Only the TAB Bistro");
  });
  it("refuses withdrawn membership", async () => {
    const { client } = clientFor([]);
    await expect(requireTabMenuAccess(client, "removed")).rejects.toThrow("Only the TAB Bistro");
  });
  it("refuses when the membership check fails", async () => {
    const { client } = clientFor(null, new Error("offline"));
    await expect(requireTabMenuAccess(client, "staff")).rejects.toThrow("Only the TAB Bistro");
  });
});