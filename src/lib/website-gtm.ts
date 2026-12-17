import { zoneOf } from "./site-boundary";

export const GTM_CONTAINER_ID = "GTM-W6CXLC4T";
const SCRIPT_ID = "xtsy-website-gtm";

export function gtmAllowed(pathname: string, search = ""): boolean {
  return zoneOf(pathname, search) === "website";
}

/** Website only: no staff identity, orders, customer fields or custom events are sent here. */
export function installWebsiteGtm(): void {
  if (!gtmAllowed(window.location.pathname, window.location.search)) return;
  if (document.getElementById(SCRIPT_ID)) return;
  const target = window as Window & { dataLayer?: unknown[] };
  target.dataLayer ??= [];
  // A consent manager in GTM must update these after the visitor makes a choice.
  // Do not assume that installing a container grants advertising or analytics consent.
  function consentDefault(..._args: unknown[]) {
    target.dataLayer!.push(arguments);
  }
  consentDefault("consent", "default", {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  target.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const script = document.createElement("script");
  script.id = SCRIPT_ID;
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;
  document.head.appendChild(script);
}