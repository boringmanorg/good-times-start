/**
 * Cache headers for responses that leave the server without one. Hashed /assets/* already get
 * "immutable" from the host; this covers public website pages and the media in /public so
 * repeat visits and the CDN stop re-downloading them. Staff screens, guest ordering, APIs,
 * the service worker and manifests are never cached here.
 */
const PUBLIC_PAGES = /^\/(about|integration-free-restaurant-pos|restaurant-management-software|restaurant-billing-software|restaurant-billing-app|cafe-pos|compare\/[a-z0-9-]+|guides\/[a-z0-9-]+|tools\/[a-z0-9-]+|homepage|restaurant-pos|hostel-pos|hotel-pos|resort-pos|tourism-pos|privacy|terms|refunds|tab-bistro(\/.*)?)?\/?$/;
const MEDIA = /^\/(videos|site|brand|icons)\/|^\/(og-xtsy-pos\.png|favicon\.png)$/;

export const PAGE_CACHE = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
export const MEDIA_CACHE = "public, max-age=86400, stale-while-revalidate=604800";

export function cacheHeaderFor(method: string, pathname: string, status: number, hasCookie: boolean): string | null {
  if (method !== "GET" || status !== 200 || hasCookie) return null;
  if (MEDIA.test(pathname)) return MEDIA_CACHE;
  if (PUBLIC_PAGES.test(pathname)) return PAGE_CACHE;
  return null;
}
