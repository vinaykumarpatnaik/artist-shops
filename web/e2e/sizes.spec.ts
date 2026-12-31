import { expect, test } from './kit.ts';
import { everyPlace, open } from './places.ts';

test('nothing sticks out sideways, from the smallest phone to a desk', async ({ page }) => {
  test.setTimeout(240_000);
  const wide: string[] = [];
  for (const place of await everyPlace(page)) {
    await open(page, place);
    for (const width of [320, 390, 820, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const over = await page.evaluate(() => {
        const page = document.documentElement.scrollWidth - innerWidth;
        if (page <= 0) return null;
        const worst = [...document.querySelectorAll('body *')].map(e => ({ e, right: e.getBoundingClientRect().right })).sort((a, b) => b.right - a.right)[0]!;
        return `${page}px, by ${worst.e.tagName.toLowerCase()}.${worst.e.getAttribute('class') ?? ''}`;
      });
      if (over) wide.push(`${place.name} at ${width}: ${over}`);
    }
  }
  expect(wide).toEqual([]);
});

test('everything you press is big enough for a thumb', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 800 });
  const small: string[] = [];
  for (const place of await everyPlace(page)) {
    await open(page, place);
    small.push(...(await page.evaluate(() => [...document.querySelectorAll('button, .button, input:not([type=radio], [type=checkbox], [type=file]), select, textarea, summary, .pick label')].filter(e => (e as HTMLElement).offsetParent && !e.closest('.unseen')).map(e => ({ e, box: e.getBoundingClientRect() })).filter(({ box }) => box.height > 1 && (box.height < 43.5 || box.width < 43.5)).map(({ e, box }) => `${e.tagName.toLowerCase()} "${(e.textContent ?? '').slice(0, 30)}" ${Math.round(box.width)}x${Math.round(box.height)}`))).map(s => `${place.name}: ${s}`));
  }
  expect(small).toEqual([]);
});
