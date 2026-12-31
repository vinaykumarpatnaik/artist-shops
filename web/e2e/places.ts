import type { Page } from '@playwright/test';
import { addToBasket, allWorks, expect, OFFICE, placeOrder, plenty, SHOP, signIn, studioOf, STUDIO } from './kit.ts';

export interface Place { name: string; address: string }

/** Opens every kind of page once, signed in and with something on it, for the tests that look at all of them. */
export async function everyPlace(page: Page): Promise<Place[]> {
  const items = await plenty(page.request, 2), works = await allWorks(page.request), work = items[0]!.work, { order, access } = await placeOrder(page.request, items);
  const sold = works.find(w => w.choices.every(c => c.stock === 0));
  await addToBasket(page, items[0]!);
  await page.evaluate(kept => localStorage.setItem('shop.orders', JSON.stringify([kept])), { id: order.id, access, at: Date.now() });
  await studioOf(page, work.artistId);
  await signIn(page, OFFICE, null);
  return [
    ['home', `${SHOP}/`], ['results', `${SHOP}/works?q=calm`], ['nothing-found', `${SHOP}/works?q=calm&max=1`], ['work', `${SHOP}/works/${work.id}`], ...(sold ? [['sold-work', `${SHOP}/works/${sold.id}`] as const] : []),
    ['artists', `${SHOP}/artists`], ['artist', `${SHOP}/artists/${work.artistId}`], ['basket', `${SHOP}/basket`], ['checkout', `${SHOP}/checkout`], ['orders', `${SHOP}/orders`], ['order', `${SHOP}/orders/${order.id}`], ['about', `${SHOP}/about`],
    ['studio-home', `${STUDIO}/`], ['studio-orders', `${STUDIO}/orders`], ['studio-order', `${STUDIO}/orders/${order.parcels.find(p => p.artistId === work.artistId)!.id}`], ['studio-works', `${STUDIO}/works`], ['studio-new-work', `${STUDIO}/works/new`], ['studio-work', `${STUDIO}/works/${work.id}`], ['studio-page', `${STUDIO}/page`],
    ['office-home', `${OFFICE}/`], ['office-orders', `${OFFICE}/orders`], ['office-order', `${OFFICE}/orders/${order.id}`], ['office-artists', `${OFFICE}/artists`], ['office-artist', `${OFFICE}/artists/${work.artistId}`],
  ].map(([name, address]) => ({ name: name!, address: address! }));
}

/** Goes there and waits until the page has settled: its heading, its data and its pictures. */
export async function open(page: Page, place: Place) {
  await page.goto(place.address);
  await expect(page.getByRole('heading', { level: 1 }), place.name).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
}
export const paint = (page: Page, theme: 'light' | 'dark') => page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
