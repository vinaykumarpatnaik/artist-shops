import { expect, test } from './kit.ts';

test('typing a feeling shows art, and every result says why', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Say it in your own words').fill('something calm for the bedroom');
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page).toHaveURL(/\/works\?q=something\+calm/);
  await expect(page.getByRole('heading', { level: 1, name: /^\d+ works?\.$/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Calm' })).toBeVisible();
  const results = page.getByRole('region', { name: 'Results' }).getByRole('listitem').filter({ has: page.getByRole('heading') });
  const why = page.getByRole('region', { name: 'Results' }).locator('.why');
  await expect(results.first()).toBeVisible();
  await expect(why).toHaveCount(await results.count());
  for (const words of await why.allTextContents()) expect(words.trim()).not.toBe('');
});

test('a feeling on the home page is one press away', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('list', { name: 'Or start with a feeling' }).getByRole('link', { name: 'Dreamy' }).click();
  await expect(page.getByRole('button', { name: 'Remove Dreamy' })).toBeVisible();
});

test('taking out one understood part keeps the rest', async ({ page }) => {
  await page.goto('/works?q=calm+and+blue');
  const chips = page.getByRole('list', { name: 'What we understood' });
  await expect(chips.getByRole('button')).toHaveCount(2);
  await chips.getByRole('button', { name: 'Remove Calm' }).click();
  await expect(chips.getByRole('button')).toHaveCount(1);
  await expect(chips.getByRole('button', { name: 'Remove Blue' })).toBeVisible();
  await expect(page).toHaveURL(/\/works\?q=blue$/);
  await expect(page.getByRole('searchbox')).toHaveValue('blue');
});

test('words nobody knows still lead somewhere', async ({ page }) => {
  await page.goto('/works?q=zzqx');
  await expect(page.getByText('We left out “zzqx”.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Calm' }).first()).toBeVisible();
});

test('Back and reload keep the place', async ({ page }) => {
  await page.goto('/works?q=calm');
  const last = page.getByRole('region', { name: 'Results' }).getByRole('heading').last();
  await last.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  const before = await page.evaluate(() => scrollY), title = await last.innerText();
  await last.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/works\?q=calm$/);
  await expect(page.getByRole('button', { name: 'Remove Calm' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before - 200);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove Calm' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('calm');
});

test('light or dark is remembered', async ({ page }) => {
  await page.goto('/');
  const dark = page.getByRole('switch', { name: 'Dark mode' }), html = page.locator('html');
  await expect(dark).not.toBeChecked();
  await dark.click();
  await expect(dark).toBeChecked();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(dark).toBeChecked();
  await dark.click();
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('without a choice, the device decides', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('an address that leads nowhere says so and leads on', async ({ page, allow }) => {
  allow(404);
  expect((await page.goto('/nothing-here'))!.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: /isn’t on the wall/ })).toBeVisible();
  expect((await page.goto('/works/nothing-here'))!.status()).toBe(404);
  await page.getByRole('link', { name: 'Look at the art' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'What should the room feel like?' })).toBeVisible();
});
