import { expect, test as base, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { SHOP, STUDIO } from '../playwright.config.ts';
import type { Choice, Found, Me, Order, OrderRequest, Pay, Quote, Settings, Work } from '../src/shared/types.ts';

export { expect };
export { OFFICE, SHOP, STUDIO } from '../playwright.config.ts';

/**
 * Every test also watches the page: nothing in the console, nothing blocked by the content policy, nothing asked
 * of another site, and no failed request that the test did not expect.
 */
export const test = base.extend<{ allow(...statuses: number[]): void }>({
  allow: [async ({ page, browserName }, use) => {
    const wrong: string[] = [], expected = new Set<number>(), failed: { status: number; what: string }[] = [];
    await page.addInitScript(() => addEventListener('securitypolicyviolation', e => console.error(`Blocked by the content policy: ${e.violatedDirective} ${e.blockedURI}`)));
    page.on('pageerror', e => wrong.push(`Error on the page: ${e.message}`));
    page.on('console', m => {
      // Browsers report a refused request here too. Those are judged by their status below.
      // In WebKit, taking a picture of a page adds a style to it, which our policy blocks. The other browsers still watch for real ones.
      if (browserName === 'webkit' && /hash, its nonce, or 'unsafe-inline' does not appear in the style-src|style-src-elem inline/.test(m.text())) return;
      if (m.type() === 'error' && !/Failed to load resource|the server responded with a status/i.test(m.text())) wrong.push(`Console: ${m.text()}`);
    });
    page.on('request', r => { const url = new URL(r.url()); if (/^(https?|wss?):$/.test(url.protocol) && url.hostname !== '127.0.0.1') wrong.push(`Asked another site: ${url.origin}`); });
    page.on('response', r => { if (r.status() >= 400) failed.push({ status: r.status(), what: `${r.request().method()} ${r.url()}` }); });
    await use((...statuses) => { for (const s of statuses) expected.add(s); });
    // Before anyone signs in, asking "who am I" is answered with 401. That is how the sign-in page knows to show itself.
    for (const f of failed) if (!expected.has(f.status) && !(f.status === 401 && f.what.endsWith('/me'))) wrong.push(`${f.status} for ${f.what}`);
    expect(wrong).toEqual([]);
  }, { auto: true }],
});

export interface Buyable { work: Work; choice: Choice }

/** Every live work, straight from the API. Tests choose from what is there instead of naming works that may change. */
export async function allWorks(request: APIRequestContext): Promise<Work[]> {
  const works: Work[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const answer = await request.get(`${SHOP}/api/works?page=${page}`);
    expect(answer.ok()).toBe(true);
    const found = await answer.json() as Found;
    works.push(...found.results.map(r => r.work)); pages = found.pages;
  }
  return works;
}

/** The choices with the most left, one per artist, so tests that run side by side don't buy the last one from each other. */
export async function plenty(request: APIRequestContext, count: number): Promise<Buyable[]> {
  const all = (await allWorks(request)).flatMap(work => work.choices.map(choice => ({ work, choice }))).sort((a, b) => b.choice.stock - a.choice.stock);
  const out: Buyable[] = [];
  for (const b of all) if (b.choice.stock > 1 && !out.some(o => o.work.artistId === b.work.artistId)) out.push(b);
  expect(out.length, 'artists with prints left to buy').toBeGreaterThanOrEqual(count);
  return out.slice(0, count);
}

export const buyer = { name: 'Robin Example', email: 'robin@example.com', street: '12 Example Street', city: 'Portland', region: 'OR', postcode: '97201' };

/** Places an order through the API, for tests that are about what happens afterwards. */
export async function placeOrder(request: APIRequestContext, items: Buyable[], pay: Pay = 'approve', email = buyer.email) {
  const settings = await (await request.get(`${SHOP}/api/settings`)).json() as Settings, delivery = settings.delivery[0]!.id, lines = items.map(i => ({ sku: i.choice.sku, qty: 1 }));
  const quote = await (await request.post(`${SHOP}/api/quote`, { data: { lines, delivery } })).json() as Quote;
  const order: OrderRequest = {
    key: crypto.randomUUID(), lines, delivery, total: quote.total, pay,
    customer: { name: buyer.name, email, note: '', address: { street: buyer.street, more: '', city: buyer.city, region: buyer.region, postcode: buyer.postcode, country: 'US' } },
  };
  const answer = await request.post(`${SHOP}/api/orders`, { data: order });
  expect(answer.status(), await answer.text()).toBe(201);
  return await answer.json() as { order: Order; access: string };
}

/** Opens a work and puts the chosen size in the basket. */
export async function addToBasket(page: Page, { work, choice }: Buyable) {
  await page.goto(`${SHOP}/works/${work.id}`);
  await expect(page.getByRole('heading', { level: 1, name: work.title })).toBeVisible();
  if (work.choices.length > 1) await choose(page, 'Choose', choice.label);
  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(page.getByRole('link', { name: 'Go to basket, 1 of this inside' })).toBeVisible();
}

export async function fillCheckout(page: Page) {
  await expect(page.getByRole('heading', { name: 'Where should it go?' })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill(buyer.name);
  await page.getByLabel('Email', { exact: true }).fill(buyer.email);
  await page.getByLabel('Street and number').fill(buyer.street);
  await page.getByLabel('City').fill(buyer.city);
  await page.getByLabel('State or region').fill(buyer.region);
  await page.getByLabel('Postal code').fill(buyer.postcode);
}
export const placeButton = (page: Page) => page.getByRole('button', { name: /^Place the order for \$/ });

/** Chooses a kit "pick" by its words. A price or another note may follow them. The real button lies over the words, so that is what gets pressed. */
export const choose = (page: Page | Locator, group: string, option: string) => {
  const name = new RegExp(`^${option.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`), box = page.getByRole('group', { name: group });
  return box.getByRole('radio', { name }).or(box.getByRole('checkbox', { name })).first().check();
};

/** Signs in on the studio or the office as the person with this artist's shop, or as the owner. */
export async function signIn(page: Page, address: string, artistId: string | null) {
  const { people } = await (await page.request.get(`${address}/api/demo/people`)).json() as { people: Me[] };
  const person = people.find(p => (artistId ? p.artistId === artistId : p.role === 'owner'));
  expect(person, 'someone in the demo to sign in as').toBeTruthy();
  await page.goto(address);
  await page.getByRole('button', { name: `Sign in as ${person!.name}` }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`, ${person!.name}\\.$`) })).toBeVisible();
  return person!;
}

/** Any artist who has something for sale. */
export const anArtist = async (page: Page) => (await allWorks(page.request))[0]!.artistId;
export const studioOf = (page: Page, artistId: string) => signIn(page, STUDIO, artistId);
export const isDark = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme === 'dark');
