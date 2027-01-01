import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";
import { PersistentFrame } from "@/components/AppShell";
import { AuthProvider } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { PreloadScreens } from "@/components/PreloadScreens";
import { CounterPrintWatcher, IncomingKotWatcher, PrintHost } from "@/components/PrintHost";

const LiveSync = lazy(() => import("@/components/LiveSync").then((m) => ({ default: m.LiveSync })));
const RoomBillMover = lazy(() => import("@/components/front-desk/RoomBillMover").then((m) => ({ default: m.RoomBillMover })));
const AppInstall = lazy(() => import("@/components/AppInstall").then((m) => ({ default: m.AppInstall })));

/**
 * Everything the staff apps need around every screen. Loaded only off public pages (see
 * public-paths.ts). The sign-in state starts here, inside the lazy boundary: if it started above,
 * it would finish loading before this chunk arrives and the first render would not match the
 * server's HTML (hydration error on every staff screen).
 */
export default function StaffLayer({ children }: { children: ReactNode }) {
  // Background downloads wait for content; explicit local print jobs remain available immediately.
  const [backgroundReady, setBackgroundReady] = useState(false);
  const onContentReady = useCallback(() => setBackgroundReady(true), []);
  return (
    <AuthProvider>
      <Toaster position="top-center" richColors closeButton />
      <PrintHost />
      <IncomingKotWatcher />
      <CounterPrintWatcher />
      {backgroundReady ? (
        <Suspense fallback={null}>
          <LiveSync />
          <RoomBillMover />
          <AppInstall />
          <PreloadScreens />
        </Suspense>
      ) : null}
      <PersistentFrame onContentReady={onContentReady} backgroundReady={backgroundReady}>{children}</PersistentFrame>
    </AuthProvider>
  );
}
