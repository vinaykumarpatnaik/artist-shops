import { test } from './kit.ts';
import { everyPlace, open, paint } from './places.ts';

// Not a comparison with old pictures: a set for a person to look through after a change.
test('pictures of the main pages', async ({ page }) => {
  test.setTimeout(300_000);
  const places = await everyPlace(page);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const theme of ['light', 'dark'] as const) {
      await paint(page, theme);
      for (const place of places) {
        await open(page, place);
        // Pictures further down load when they come near, so the page is walked through once first.
        await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise(done => setTimeout(done, 60)); } scrollTo(0, 0); });
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: `test-results/pictures/${place.name}-${width}-${theme}.jpg`, type: 'jpeg', quality: 65, fullPage: true });
      }
    }
  }
});
