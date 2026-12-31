import AxeBuilder from '@axe-core/playwright';
import { expect, OFFICE, STUDIO, test } from './kit.ts';
import { everyPlace, open, paint } from './places.ts';

for (const theme of ['light', 'dark'] as const) {
  test(`every page can be read by everyone, ${theme}`, async ({ page }) => {
    test.setTimeout(240_000);
    await paint(page, theme);
    // The sign-in pages have to be looked at before anyone signs in.
    const places = [{ name: 'studio-sign-in', address: STUDIO }, { name: 'office-sign-in', address: OFFICE }];
    const found: string[] = [];
    const look = async (list: typeof places) => {
      for (const place of list) {
        await open(page, place);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
        found.push(...violations.map(v => `${place.name}: ${v.id}, ${v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(' and ')}`));
      }
    };
    await look(places);
    await look(await everyPlace(page));
    expect(found).toEqual([]);
  });
}
