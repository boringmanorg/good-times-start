import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import StaffLayer from "./StaffLayer";

const frame = vi.hoisted(() => ({ ready: undefined as (() => void) | undefined }));
vi.mock("@/components/AppShell", () => ({
  PersistentFrame: ({ children, onContentReady }: { children: ReactNode; onContentReady: () => void }) => {
    frame.ready = onContentReady;
    return <>{children}</>;
  },
}));
vi.mock("@/lib/auth-context", () => ({ AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/LiveSync", () => ({ LiveSync: () => <span>Sync service</span> }));
vi.mock("@/components/AppInstall", () => ({ AppInstall: () => <span>Install service</span> }));
vi.mock("@/components/PreloadScreens", () => ({ PreloadScreens: () => <span>Screen preloading</span> }));
vi.mock("@/components/PrintHost", () => ({
  PrintHost: () => <span>Explicit print service</span>,
  IncomingKotWatcher: () => <span>Incoming KOT service</span>,
  CounterPrintWatcher: () => <span>Counter print service</span>,
}));

afterEach(() => { cleanup(); frame.ready = undefined; });

describe("first-screen background loading", () => {
  it("keeps floor and printing available before background downloads start", () => {
    render(<StaffLayer><h1>Floor content</h1></StaffLayer>);
    expect(screen.getByRole("heading", { name: "Floor content" })).toBeTruthy();
    expect(screen.getByText("Explicit print service")).toBeTruthy();
    expect(screen.getByText("Incoming KOT service")).toBeTruthy();
    expect(screen.getByText("Counter print service")).toBeTruthy();
    expect(screen.queryByText("Sync service")).toBeNull();
    expect(screen.queryByText("Install service")).toBeNull();
    expect(screen.queryByText("Screen preloading")).toBeNull();
  });

  it("starts background services once content is ready without replacing the floor", async () => {
    render(<StaffLayer><h1>Floor content</h1></StaffLayer>);
    await act(async () => { frame.ready?.(); });
    expect(await screen.findByText("Sync service")).toBeTruthy();
    expect(screen.getByText("Install service")).toBeTruthy();
    expect(screen.getByText("Screen preloading")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Floor content" })).toBeTruthy();
    expect(screen.getAllByText("Explicit print service")).toHaveLength(1);
  });
});