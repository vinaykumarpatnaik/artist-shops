import type { Work } from '../src/shared/types.ts';
import { addToBasket, allWorks, choose, expect, fillCheckout, placeButton, plenty, SHOP, test } from './kit.ts';

test('buying a work, from the wall to "It’s yours"', async ({ page }) => {
  const [item] = await plenty(page.request, 1);
  await addToBasket(page, item!);
  await page.getByRole('link', { name: 'Go to basket, 1 of this inside' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your basket.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 3, name: item!.work.title })).toBeVisible();
  await page.getByRole('link', { name: 'Check out' }).click();
  await fillCheckout(page);
  await placeButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
  await expect(page).toHaveURL(/\/orders\/[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
  await expect(page.getByRole('link', { name: 'Basket, empty' })).toBeVisible();
  // The key that opens the order is kept in this browser, so a reload and the list both still open it.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
  const number = new URL(page.url()).pathname.split('/').at(-1)!;
  await page.goto('/orders');
  await page.getByRole('link', { name: number }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
});

test('a declined payment buys nothing and loses nothing', async ({ page, allow }) => {
  allow(402);
  const [item] = await plenty(page.request, 1);
  await addToBasket(page, item!);
  await page.goto('/checkout');
  await fillCheckout(page);
  await choose(page, 'The bank should', 'Decline it');
  await placeButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByLabel('City')).toHaveValue('Portland');
  await expect(page.getByRole('link', { name: 'Basket, 1 inside' })).toBeVisible();
  await choose(page, 'The bank should', 'Approve it');
  await placeButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
});

test('a payment the bank asks about waits for a yes', async ({ page }) => {
  const [item] = await plenty(page.request, 1);
  await addToBasket(page, item!);
  await page.goto('/checkout');
  await fillCheckout(page);
  await choose(page, 'The bank should', 'Ask me to confirm');
  await placeButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'One more step.' })).toBeVisible();
  await page.getByRole('button', { name: /^Confirm \$/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
});

test('saying no to the bank cancels the order', async ({ page }) => {
  const [item] = await plenty(page.request, 1);
  await addToBasket(page, item!);
  await page.goto('/checkout');
  await fillCheckout(page);
  await choose(page, 'The bank should', 'Ask me to confirm');
  await placeButton(page).click();
  await page.getByRole('button', { name: 'Don’t pay' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'This order is cancelled.' })).toBeVisible();
});

test('two artists in one basket become two parcels', async ({ page }) => {
  const items = await plenty(page.request, 2);
  for (const item of items) await addToBasket(page, item);
  await page.goto('/basket');
  for (const { work } of items) await expect(page.getByRole('region', { name: `From ${work.artistName}` })).toBeVisible();
  await page.getByRole('link', { name: 'Check out' }).click();
  await fillCheckout(page);
  await placeButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
  for (const { work } of items) await expect(page.getByRole('region', { name: `Parcel from ${work.artistName}` })).toContainText(work.title);
  await expect(page.getByRole('region', { name: /^Parcel from/ })).toHaveCount(2);
});

test('the empty form says what is missing and keeps the rest', async ({ page, allow }) => {
  allow(422);
  const [item] = await plenty(page.request, 1);
  await addToBasket(page, item!);
  await page.goto('/checkout');
  await page.getByLabel('Name', { exact: true }).fill('Robin Example');
  await placeButton(page).click();
  await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Email', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Robin Example');
});

test('a sold work can’t be bought', async ({ page }) => {
  const gone = (await allWorks(page.request)).find((w: Work) => w.choices.length > 0 && w.choices.every(c => c.stock === 0));
  expect(gone, 'a sold work in the demo').toBeTruthy();
  await page.goto(`/works/${gone!.id}`);
  await expect(page.getByRole('heading', { level: 1, name: gone!.title })).toBeVisible();
  await expect(page.getByText('Sold', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Add/ })).toHaveCount(0);
  // Someone had it in their basket when it sold.
  await page.evaluate(sku => localStorage.setItem('shop.basket', JSON.stringify([{ sku, qty: 1 }])), gone!.choices[0]!.sku);
  await page.goto('/basket');
  await expect(page.getByRole('link', { name: 'Check out' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Take it out' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your basket is empty.' })).toBeVisible();
});

test('the shop works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = { get() { throw new DOMException('Storage is blocked', 'SecurityError'); } };
    Object.defineProperty(window, 'localStorage', blocked);
    Object.defineProperty(window, 'sessionStorage', blocked);
  });
  const [item] = await plenty(page.request, 1);
  await page.goto('/');
  await page.getByRole('switch', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await addToBasket(page, item!);
  // From here only links, because a reload has nothing to remember the basket with.
  await page.getByRole('link', { name: 'Go to basket, 1 of this inside' }).click();
  await page.getByRole('link', { name: 'Check out' }).click();
  await fillCheckout(page);
  await placeButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
});

test('a shop visitor can’t reach the other sides', async ({ page }) => {
  for (const path of ['/api/studio/me', '/api/office/orders', '/internal/jwks', '/actuator/health', '/api/demo/people']) {
    expect((await page.request.get(SHOP + path)).status(), path).toBe(404);
  }
});

test('one hurried double press sends one order', async ({ page }) => {
  const [item] = await plenty(page.request, 1), sent: string[] = [];
  await addToBasket(page, item!);
  await page.goto('/checkout');
  await fillCheckout(page);
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/orders')) sent.push(r.url()); });
  await placeButton(page).dblclick();
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
  expect(sent).toHaveLength(1);
});
