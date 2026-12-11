import { queryOptions } from '@tanstack/react-query';
import { TAB_WEBSITE } from 'virtual:tab-website';
import type { Storefront } from './guest-order-logic';

/** TAB Bistro's public details and menu as baked in at publish time (src/build/tab-snapshot.ts). */
export type TabWebsite = Pick<Storefront, 'name' | 'slug' | 'address' | 'phone' | 'menu' | 'categoryOrder' | 'pricesIncludeGst'> & {
  branding: NonNullable<Storefront['branding']>;
  online: boolean;
};

// Static: no database or server call when a visitor opens a TAB Bistro page.
export const tabWebsiteQuery = queryOptions({ queryKey: ['tab-public-website'], queryFn: (): TabWebsite | null => TAB_WEBSITE, staleTime: Infinity });
export const TAB_HOURS: string | null = null;
export function tabHead(title: string, description: string, path: string) {
  const url = `https://posbyxtsy.club${path}`;
  return { meta: [{ title }, { name: 'description', content: description },
    { property: 'og:title', content: title }, { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' }, { property: 'og:url', content: url },
    { name: 'twitter:card', content: 'summary_large_image' }], links: [{ rel: 'canonical', href: url }] };
}