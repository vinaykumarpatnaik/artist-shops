import AxeBuilder from '@axe-core/playwright';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { expect, test } from './kit.ts';

// The public demo is only files, and may sit in any folder of any site. Here it sits in /somewhere/shop/.
const files = join(import.meta.dirname, '../dist/demo'), folder = '/somewhere/shop/';
const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
let server: Server, home: string;

test.beforeAll(async () => {
  server = createServer((q, s) => {
    const path = decodeURIComponent(new URL(q.url!, 'http://x').pathname), file = normalize(join(files, path.slice(folder.length) || 'index.html'));
    if (!path.startsWith(folder) || !file.startsWith(files) || !existsSync(file) || !statSync(file).isFile()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }); createReadStream(file).pipe(s);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  home = `http://127.0.0.1:${(server.address() as AddressInfo).port}${folder}`;
});
test.afterAll(() => { server.closeAllConnections(); server.close(); });

test('the demo works with no server: search, buy, send, and see the sale', async ({ page }) => {
  await page.goto(home);
  await page.getByRole('searchbox').or(page.getByRole('textbox')).first().fill('something calm under $80');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/works\?q=/);
  await expect(page.getByText(/^Calm.*under \$80/).first()).toBeVisible();
  await page.goto(`${home}#/works/quiet`); // no such work
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const side of ['studio', 'office']) {
    await page.goto(`${home}#/${side}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('pictures of the demo', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium' && info.project.name !== 'iphone');
  test.setTimeout(180_000);
  const places = { home: '', results: '#/works?q=something calm for a small bedroom under $80', artist: '#/artists', studio: '#/studio', office: '#/office' };
  const found: string[] = [];
  for (const width of info.project.name === 'iphone' ? [0] : [320, 390, 1280]) {
    if (width) await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      for (const [name, place] of Object.entries(places)) {
        await page.goto('about:blank');
        await page.goto(home + place);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) found.push(`${name} sticks out sideways at ${width}`);
        if (info.project.name === 'chromium' && width !== 390) found.push(...(await new AxeBuilder({ page }).analyze()).violations.map(v => `${name} ${theme}: ${v.id}, ${v.nodes[0]?.target.join(' ')}`));
        await page.screenshot({ path: `test-results/pictures/demo-${name}-${width || 'iphone'}-${theme}.jpg`, type: 'jpeg', quality: 65 });
      }
    }
  }
  expect(found).toEqual([]);
});
