import type { Locator, Page } from '@playwright/test';
import { buyer, expect, plenty, test } from './kit.ts';

/** Presses Tab until the wanted thing has focus, as someone without a mouse would. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 150; i++) {
    if (await target.evaluate(e => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Tab never reached it');
}
const pressOn = async (page: Page, target: Locator) => { await tabTo(page, target); await page.keyboard.press('Enter'); };

test('a whole purchase with the keyboard alone', async ({ page, browserName }) => {
  // Safari leaves links out of the Tab order unless its own setting is on, so this says nothing about our pages there.
  test.skip(browserName === 'webkit', 'Tab skips links in this browser by default');
  const [item] = await plenty(page.request, 1), { work, choice } = item!;
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to the page' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await tabTo(page, page.getByRole('searchbox'));
  await page.keyboard.type(work.title);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/works\?q=/);

  await page.goto(`/works/${work.id}`);
  if (work.choices.length > 1) {
    const radios = page.getByRole('group', { name: 'Choose' }).getByRole('radio'), wanted = work.choices.indexOf(choice);
    // Tab enters a group of radio buttons at the chosen one, and the arrows move inside it.
    await expect(radios).toHaveCount(work.choices.length);
    const chosen = await radios.evaluateAll(all => all.findIndex(r => (r as HTMLInputElement).checked));
    await tabTo(page, radios.nth(chosen));
    for (let i = chosen; i !== wanted; i += Math.sign(wanted - i)) await page.keyboard.press(wanted > i ? 'ArrowDown' : 'ArrowUp');
    await expect(radios.nth(wanted)).toBeChecked();
  }
  await pressOn(page, page.getByRole('button', { name: 'Add to basket' }));
  await pressOn(page, page.getByRole('link', { name: /^Go to basket/ }));
  await expect(page.getByRole('heading', { level: 1, name: 'Your basket.' })).toBeFocused();
  await pressOn(page, page.getByRole('link', { name: 'Check out' }));
  const fields: [string, string][] = [['Name', buyer.name], ['Email', buyer.email], ['Street and number', buyer.street], ['City', buyer.city], ['State or region', buyer.region], ['Postal code', buyer.postcode]];
  for (const [label, words] of fields) { await tabTo(page, page.getByLabel(label, { exact: true })); await page.keyboard.type(words); }
  await pressOn(page, page.getByRole('button', { name: /^Place the order for/ }));
  await expect(page.getByRole('heading', { level: 1, name: 'It’s yours.' })).toBeVisible();
});

test('a question holds the focus, and Escape closes it', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Tab skips links in this browser by default');
  await page.goto('/orders');
  await page.evaluate(() => localStorage.setItem('shop.orders', JSON.stringify([{ id: '7KQ2M-X9D4T', access: 'x', at: 1 }])));
  await page.reload();
  const open = page.getByRole('button', { name: 'Clear this list' });
  await pressOn(page, open);
  const question = page.getByRole('dialog', { name: 'Clear this list?' });
  await expect(question).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(open).toBeFocused();
});
