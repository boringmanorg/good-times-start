import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = readFileSync("src/routes/__root.tsx", "utf8");
const shell = readFileSync("src/components/AppShell.tsx", "utf8");
const live = readFileSync("src/components/LiveSync.tsx", "utf8");

describe("staff startup boundaries", () => {
  it("keeps staff authentication out of the shared entry", () => {
    expect(root).not.toMatch(/^import \{ AuthProvider \}/m);
    expect(root).toContain('lazy(() => import("@/components/PublicAuthLayer"))');
  });

  it("keeps the full sync engine and guest/admin tools out of the eager shell", () => {
    expect(shell).not.toMatch(/^import[\s\S]*?from "@\/lib\/cloud-sync";/m);
    expect(shell).toContain('from "@/lib/sync-status"');
    expect(shell).toContain('lazy(() =>\n  import("@/components/GuestOrders")');
    expect(shell).toContain('lazy(() =>\n  import("@/components/AdminAlerts")');
  });

  it("loads sync after the frame and retries it when the connection returns", () => {
    expect(live).not.toContain('import { startLiveSync } from "@/lib/cloud-sync"');
    expect(live).toContain('import("@/lib/cloud-sync")');
    expect(live).toContain('window.addEventListener("online", start)');
  });
});
