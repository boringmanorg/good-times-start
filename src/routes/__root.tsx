import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import headingFont from "@fontsource/staatliches/files/staatliches-latin-400-normal.woff2?url";
import bodyFont from "@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2?url";
import decoHeadingFont from "@fontsource/federo/files/federo-latin-400-normal.woff2?url";
import decoBodyFont from "@fontsource-variable/jost/files/jost-latin-wght-normal.woff2?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { isPublicPath } from "@/lib/public-paths";
import { homeLinkFor, zoneOf } from "@/lib/site-boundary";
import { afterPageLoad, installWebsiteGtm, startWebsiteConsent } from "@/lib/website-gtm";
import consentDefaults from "@/lib/consent-defaults.js?raw";

/** "Go home" only on the website: the software and the website never link to each other. */
function useHomeLink() {
  const loc = useRouterState({ select: (s) => ({ pathname: s.location.pathname, search: s.location.searchStr }) });
  return homeLinkFor(zoneOf(loc.pathname, loc.search));
}

/** The staff layer (sync, printing, the POS frame) as its own chunk: public pages never download it. */
const loadStaffLayer = () => import("@/components/StaffLayer");
const StaffLayer = lazy(loadStaffLayer);
// Staff screens always need it: start the download with the entry instead of after the first render.
if (typeof window !== "undefined" && zoneOf(window.location.pathname, window.location.search) === "software") void loadStaffLayer().catch(() => undefined);
const WebsiteConsent = lazy(() => import("@/components/site/WebsiteConsent"));
/** Guest pages keep sign-in context without putting staff auth and cryptography in the shared entry. */
const PublicAuthLayer = lazy(() => import("@/components/PublicAuthLayer"));

function NotFoundComponent() {
  const home = useHomeLink();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          {home ? (
            <a
              href={home.href}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              {home.label}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => window.history.back()}
              className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Go back
            </button>
          )}
        </div>
        {home ? <Suspense fallback={null}><WebsiteConsent /></Suspense> : null}
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  const home = useHomeLink();
  useEffect(() => {
    if (isStaleChunkError(error) && reloadOnceForStaleChunk()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. Try again, or refresh the page.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          {home ? (
            <a
              href={home.href}
              className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {home.label}
            </a>
          ) : null}
        </div>
        {home ? <Suspense fallback={null}><WebsiteConsent /></Suspense> : null}
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ matches }) => {
    // The website has its own type; the POS keeps its own. Preload only the pair this page uses.
    const path = matches[matches.length - 1]?.pathname ?? "/";
    const website = isPublicPath(path) && zoneOf(path, "") === "website";
    return {
    scripts: [{ children: consentDefaults }],
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "XTSY POS" },
      { name: "description", content: "Restaurant billing, KOTs and live multi-device sync for India — works offline." },
      { name: "author", content: "XTSY" },
      { property: "og:title", content: "XTSY POS" },
      { property: "og:description", content: "Restaurant billing, KOTs and live multi-device sync for India — works offline." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "preload", as: "font", type: "font/woff2", href: website ? decoHeadingFont : headingFont, crossOrigin: "anonymous" },
      { rel: "preload", as: "font", type: "font/woff2", href: website ? decoBodyFont : bodyFont, crossOrigin: "anonymous" },
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
    ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  // Every page, staff apps included, wears the xtsy.one look from the first paint (owner, 27 Nov 2026).
  return (
    <html lang="en" className="theme-xtsy">
      <head>
        <HeadContent />
      </head>
      <body>
        <div id="website-content">
        {children}
        </div>
        <Scripts />
      </body>
    </html>
  );
}

const RELOAD_KEY = "xtsy-stale-chunk-reload";

/** After a deploy, an open tab may request old hashed chunks that no longer exist: reload once to pick up the new build. */
function reloadOnceForStaleChunk(): boolean {
  if (typeof window === "undefined") return false;
  const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
  if (Date.now() - last < 10_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}

function isStaleChunkError(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|error loading dynamically imported/i.test(msg);
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const publicPage = isPublicPath(pathname);
  // The website is static (owner, 11 Dec 2026): its pages start no sign-in and reach no database.
  const websitePage = publicPage && zoneOf(pathname, searchStr) === "website";
  useEffect(() => {
    if (!websitePage) return;
    const cancelTag = afterPageLoad(installWebsiteGtm);
    const stopConsent = startWebsiteConsent();
    return () => { cancelTag(); stopConsent(); };
  }, [websitePage]);
  useEffect(() => {
    const onPreload = (e: Event) => { e.preventDefault(); reloadOnceForStaleChunk(); };
    const onRejection = (e: PromiseRejectionEvent) => {
      // Chrome cancels the page cross-fade when the counter screen is switched away; harmless, so keep it out of error reports.
      const r = e.reason as { name?: string; message?: string } | null;
      if (r?.name === "InvalidStateError" && /transition/i.test(r.message ?? "")) { e.preventDefault(); return; }
      if (isStaleChunkError(e.reason)) reloadOnceForStaleChunk();
    };
    window.addEventListener("vite:preloadError", onPreload);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("vite:preloadError", onPreload);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      {websitePage ? (
        <><Outlet /><Suspense fallback={null}><WebsiteConsent /></Suspense></>
      ) : publicPage ? (
        <Suspense fallback={null}>
          <PublicAuthLayer><Outlet /></PublicAuthLayer>
        </Suspense>
      ) : (
        <Suspense fallback={null}>
          <StaffLayer><Outlet /></StaffLayer>
        </Suspense>
      )}
    </QueryClientProvider>
  );
}
