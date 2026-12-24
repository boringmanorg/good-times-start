import { queryOptions } from '@tanstack/react-query';
import { TAB_WEBSITE } from 'virtual:tab-website';
import type { Storefront } from './guest-order-logic';
import { APP_ORIGIN } from './site-config';

/** TAB Bistro's public details and menu as baked in at publish time (src/build/tab-snapshot.ts). */
export type TabWebsite = Pick<Storefront, 'name' | 'slug' | 'address' | 'phone' | 'menu' | 'categoryOrder' | 'pricesIncludeGst'> & {
  branding: NonNullable<Storefront['branding']>;
  online: boolean;
};

// Static: no database or server call when a visitor opens a TAB Bistro page.
export const tabWebsiteQuery = queryOptions({ queryKey: ['tab-public-website'], queryFn: (): TabWebsite | null => TAB_WEBSITE, staleTime: Infinity });
export const TAB_HOURS: string | null = null;
/**
 * TAB Bistro pages: canonical on www like the rest of the site (it was the bare domain), and a
 * Restaurant entity with its menu for search and answer engines. Only facts the pages show.
 */
export function tabRestaurantNode(data: TabWebsite | null, withMenu = false) {
  if (!data) return null;
  const node: Record<string, unknown> = {
    '@type': 'Restaurant', '@id': `${APP_ORIGIN}/tab-bistro#restaurant`, name: data.name || 'TAB Bistro by XTSY',
    url: `${APP_ORIGIN}/tab-bistro`, hasMenu: `${APP_ORIGIN}/tab-bistro/menu`,
    address: { '@type': 'PostalAddress', ...(data.address ? { streetAddress: data.address } : {}), addressLocality: 'New Shillong', addressRegion: 'Meghalaya', addressCountry: 'IN' },
    ...(data.phone ? { telephone: data.phone } : {}),
    brand: { '@type': 'Brand', name: 'XTSY' },
  };
  if (withMenu) {
    const items = data.menu.filter((m) => m.id);
    const sections = [...new Set([...(data.categoryOrder ?? []), ...items.map((m) => m.category)])].filter((c) => items.some((m) => m.category === c));
    node['hasMenu'] = { '@type': 'Menu', url: `${APP_ORIGIN}/tab-bistro/menu`, hasMenuSection: sections.map((c) => ({
      '@type': 'MenuSection', name: c, hasMenuItem: items.filter((m) => m.category === c).map((m) => ({
        '@type': 'MenuItem', name: m.name, ...(m.description ? { description: m.description } : {}),
        ...(m.veg ? { suitableForDiet: 'https://schema.org/VegetarianDiet' } : {}),
        offers: { '@type': 'Offer', price: m.variants?.length ? Math.min(...m.variants.map((v) => v.price)) : m.price, priceCurrency: 'INR' },
      })),
    })) };
  }
  return node;
}

export function tabHead(title: string, description: string, path: string) {
  const url = `${APP_ORIGIN}${path}`;
  const restaurant = tabRestaurantNode(TAB_WEBSITE, path === '/tab-bistro/menu');
  return { meta: [{ title }, { name: 'description', content: description },
    { property: 'og:title', content: title }, { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' }, { property: 'og:url', content: url }, { property: 'og:site_name', content: 'TAB Bistro by XTSY' },
    { property: 'og:image', content: `${APP_ORIGIN}/og-tab-bistro.jpg` }, { property: 'og:image:width', content: '1200' }, { property: 'og:image:height', content: '630' }, { property: 'og:image:alt', content: 'TAB Bistro by XTSY, New Shillong' },
    { name: 'twitter:card', content: 'summary_large_image' }], links: [{ rel: 'canonical', href: url }],
    scripts: restaurant ? [{ type: 'application/ld+json', children: JSON.stringify({ '@context': 'https://schema.org', ...restaurant }) }] : [] };
}
