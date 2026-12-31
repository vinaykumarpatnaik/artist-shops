import { anArtist, choose, expect, OFFICE, placeOrder, plenty, SHOP, signIn, studioOf, STUDIO, test } from './kit.ts';

test('the artist packs and sends, and the buyer sees it', async ({ page }) => {
  const [item] = await plenty(page.request, 1), email = `e2e-${crypto.randomUUID()}@example.com`, { order } = await placeOrder(page.request, [item!], 'approve', email);
  await studioOf(page, item!.work.artistId);
  await page.goto(`${STUDIO}/orders/${order.parcels[0]!.id}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Pack this for Robin Example.' })).toBeVisible();
  // The artist gets an address to post to, never the buyer's email.
  await expect(page.getByText('12 Example Street')).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
  await page.getByRole('button', { name: 'Mark as packed' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Ready to send to Robin Example.' })).toBeVisible();
  await page.getByLabel('Tracking number').fill('EX123456789US');
  await page.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'On its way to Robin Example.' })).toBeVisible();

  // The buyer is on another device, so the number and the email open the order.
  await page.goto(`${SHOP}/orders/${order.id}`);
  await expect(page.getByLabel('Order number')).toHaveValue(order.id);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Find it' }).click();
  const parcel = page.getByRole('region', { name: `Parcel from ${item!.work.artistName}` });
  await expect(parcel.getByRole('listitem').filter({ hasText: 'On its way' }).first()).toHaveAttribute('aria-current', 'step');
  await expect(parcel.getByText('EX123456789US')).toBeVisible();
});

test('a wrong number and a wrong email get the same answer', async ({ page, allow }) => {
  allow(404);
  const [item] = await plenty(page.request, 1), { order } = await placeOrder(page.request, [item!]);
  const answers: string[] = [];
  for (const [number, email] of [[order.id, 'someone.else@example.com'], ['00000-00000', 'robin@example.com']] as const) {
    await page.goto('/orders');
    await page.getByLabel('Order number').fill(number);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Find it' }).click();
    answers.push(await page.getByRole('alert').innerText());
  }
  expect(answers[0]).toBe(answers[1]);
});

test('an artist adds a work from their own words and puts it on sale', async ({ page }) => {
  const artistId = await anArtist(page), title = `Harbor test ${crypto.randomUUID().slice(0, 8)}`;
  await studioOf(page, artistId);
  await page.goto(`${STUDIO}/works/new`);
  await page.getByLabel('Your words', { exact: true }).fill('A calm blue linocut of a harbor before sunrise. 8 by 10 inches, ink on cotton paper, edition of 20. $45.');
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Check the details.' })).toBeVisible();

  // What the words said is filled in. The rest is up to the artist.
  await expect(page.getByRole('group', { name: 'How it feels' }).getByRole('checkbox', { name: 'Calm' })).toBeChecked();
  await expect(page.getByRole('group', { name: 'Main colors' }).getByRole('checkbox', { name: 'Blue' })).toBeChecked();
  await expect(page.getByLabel('Price').first()).toHaveValue(/^45/);
  await page.getByLabel('Title', { exact: true }).fill(title);
  await choose(page, 'Kind', 'Print');
  await page.getByLabel('Describe the picture').fill('A flat gray harbor with two boats');
  // Taking a picture of the page itself would add a style to it in WebKit, so another page is used.
  const blank = await page.context().newPage(), picture = await blank.screenshot();
  await blank.close();
  await page.getByLabel(/^Choose (a|another) picture$/).setInputFiles({ name: 'harbor.png', mimeType: 'image/png', buffer: picture });
  await expect(page.getByRole('img', { name: 'The picture buyers will see' })).toBeVisible();
  const size = page.getByRole('group', { name: 'Size', exact: true }).first();
  await size.getByLabel('Width in inches').fill('8');
  await size.getByLabel('Height in inches').fill('10');
  const name = page.getByRole('region', { name: 'Ways to buy it' }).getByLabel('Name', { exact: true });
  if (!await name.first().inputValue()) await name.first().fill('Print');

  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/works\/(?!new)[a-z0-9-]+$/);
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  expect((await page.request.get(`${SHOP}/api/works/${id}`)).status()).toBe(404);
  await page.getByRole('button', { name: 'Put on sale' }).click();
  await expect(page.getByText('It is on sale now.')).toBeVisible();

  await page.goto(`${SHOP}/works/${id}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await expect(page.getByRole('img', { name: 'A flat gray harbor with two boats' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to basket' })).toBeVisible();

  // Left as it was found, so running the tests again meets the same shop.
  await page.goto(`${STUDIO}/works/${id}`);
  await page.getByRole('button', { name: 'Take down' }).click();
  await expect(page.getByText('It is no longer in the shop.')).toBeVisible();
});

test('the owner sees the sale', async ({ page }) => {
  const items = await plenty(page.request, 2), { order } = await placeOrder(page.request, items);
  await signIn(page, OFFICE, null);
  await expect(page.getByRole('region', { name: 'Sold in 30 days' })).toContainText(/\$\d/);
  await expect(page.getByText(/^The gallery sold \$/)).toBeVisible();
  await page.getByRole('link', { name: 'Orders' }).click();
  await page.getByLabel('Find an order').fill(order.id);
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await page.getByRole('link', { name: order.id }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Order ${order.id}.` })).toBeVisible();
  for (const { work } of items) await expect(page.getByRole('region', { name: `From ${work.artistName}` })).toContainText(work.title);
});

test('an artist can’t open the office, or another artist’s order', async ({ page, allow }) => {
  allow(403, 404);
  const [mine, theirs] = await plenty(page.request, 2), { order } = await placeOrder(page.request, [theirs!]);
  await studioOf(page, mine!.work.artistId);
  expect((await page.request.get(`${STUDIO}/api/studio/parcels/${order.parcels[0]!.id}`)).status()).toBe(404);
  await page.goto(`${STUDIO}/orders/${order.parcels[0]!.id}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('12 Example Street')).toHaveCount(0);
  await page.goto(OFFICE);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in.' })).toBeVisible();
});

test('a sign-in stays out of reach of the page', async ({ page, context }) => {
  await studioOf(page, await anArtist(page));
  const [cookie] = await context.cookies(STUDIO);
  expect(cookie).toMatchObject({ name: 'studio_session', httpOnly: true, sameSite: 'Strict' });
  expect(await page.evaluate(() => document.cookie)).toBe('');
});
