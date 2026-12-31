import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSite } from '../server/files.ts';
import { PAGES } from '../server/routes.ts';
import { readSettings } from '../server/settings.ts';
import { fill, line } from '../server/share.ts';
import { closeAll, door, INDEX, json, KEY, stub } from './server-kit.ts';

afterEach(closeAll);
const artist = { id: 'iris', name: 'Iris Example', place: 'Example Bay', line: 'I paint quiet water.', story: '', active: true, version: 1 };
const work = { id: 'low-tide', artistName: 'Iris Example', title: 'Low tide', words: 'The hour when nobody is about.', image: 'art/low-tide.jpg', alt: 'A gray beach', artistId: 'iris' };

describe('shared pages', () => {
  it("puts a work's own title, words and picture into the page", async () => {
    const { ask, gallery } = await door();
    gallery.state.reply = json({ work, artist, more: [], alike: [] });
    const { status, text, headers } = await ask('GET', '/works/low-tide?from=mail');
    expect([status, headers['content-type'], headers['cache-control']]).toEqual([200, 'text/html; charset=utf-8', 'no-cache']);
    expect(text).toContain('<title>Low tide by Iris Example</title>');
    expect(text).toContain('<meta name="description" content="The hour when nobody is about.">');
    expect(text).toMatch(/<meta property="og:image" content="http:\/\/127\.0\.0\.1:\d+\/art\/low-tide\.jpg">/);
    expect(text).toMatch(/<link rel="canonical" href="http:\/\/127\.0\.0\.1:\d+\/works\/low-tide">/);
    expect(text).not.toContain('Old words');
    expect(text.match(/<title>/g)).toHaveLength(1);
    expect(gallery.heard[0]).toMatchObject({ url: '/api/works/low-tide' });
    expect(gallery.heard[0]!.headers['x-service-key']).toBe(KEY);
  });
  it('writes hostile words as words', async () => {
    const { ask, gallery } = await door(), bad = `"><script>alert(1)</script>$&$1'</title>`;
    gallery.state.reply = json({ artist: { ...artist, name: bad, line: bad }, works: [{ ...work, image: `x" onerror="1`, alt: bad }] });
    const { text } = await ask('GET', '/artists/iris');
    expect(text).not.toMatch(/<script|onerror/);
    expect(text).toContain('&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;$&amp;$1&#39;&lt;/title&gt;');
    expect(text.split('</title>')).toHaveLength(2);
  });
  it('answers 404 for a work that is gone, with the page that says so', async () => {
    const { ask, gallery } = await door();
    gallery.state.reply = json({ code: 'not_found', message: 'No.' }, 404);
    const got = await ask('GET', '/works/gone');
    expect([got.status, got.text]).toEqual([404, INDEX]);
  });
  it('still opens when the gallery is slow, down or confused', async () => {
    const down = await door({ gallery: new URL('http://127.0.0.1:1') });
    expect(await down.ask('GET', '/works/low-tide')).toMatchObject({ status: 200, text: INDEX });
    const slow = await door({ patience: 60 });
    slow.gallery.state.reply = () => {};
    expect(await slow.ask('GET', '/works/low-tide')).toMatchObject({ status: 200, text: INDEX });
    slow.gallery.state.reply = (_req, res) => { res.end('not json'); };
    expect(await slow.ask('GET', '/works/low-tide')).toMatchObject({ status: 200, text: INDEX });
  });
  it('stops asking the gallery for someone in a great hurry, and still opens the page', async () => {
    const { ask, gallery } = await door({ rateScale: 1 / 300 });
    gallery.state.reply = json({ work, artist, more: [], alike: [] });
    const texts = [];
    for (let i = 0; i < 4; i++) texts.push((await ask('GET', '/works/low-tide')).text.includes('Low tide'));
    expect(texts).toEqual([true, true, false, false]);
    expect(gallery.heard).toHaveLength(2);
  });
  it('fills nothing in for the studio, where works are private', async () => {
    const { ask, gallery } = await door({ side: 'studio' });
    await ask('GET', '/works/low-tide');
    expect(gallery.heard).toEqual([]);
  });
  it('shortens long words between two of them, and keeps one line', () => {
    expect(line('a\n\n b\u0000c')).toBe('a b c');
    expect(line(`${'word '.repeat(60)}`)).toMatch(/^(word )+word…$/);
    expect([...line('🌊'.repeat(300))]).toHaveLength(180);
    expect(fill('<title>x</title>', { title: 't', text: '', image: 'https://evil.example/x.jpg', alt: '', address: '/', type: 'website' }, 'http://a')).not.toContain('og:image');
  });
});

describe('addresses of pages', () => {
  const pages = {
    shop: ['/', '/works?q=calm', '/works/low-tide', '/artists', '/artists/iris', '/basket', '/checkout', '/orders', '/orders/7KQ2M-X9D4T', '/about'],
    studio: ['/', '/orders', '/orders/7KQ2M-X9D4T-1', '/works', '/works/new', '/works/low-tide', '/page'],
    office: ['/', '/orders', '/orders/7KQ2M-X9D4T', '/artists', '/artists/iris'],
  } as const;
  it.each(['shop', 'studio', 'office'] as const)('%s knows its own', async side => {
    const { ask } = await door({ side });
    for (const path of pages[side]) expect((await ask('GET', path)).status, path).toBe(200);
    for (const path of ['/nothing-here', '/works/a/b', '/index']) expect(await ask('GET', path), path).toMatchObject({ status: 404, text: INDEX });
  });
  it.each(['shop', 'studio', 'office'] as const)('%s and its front door have the same pages', side => {
    const source = readFileSync(new URL(`../src/${side}/index.tsx`, import.meta.url), 'utf8');
    const written = [...source.matchAll(/<Route (?:path="([^"*]+)"|index)/g)].map(([, path = '']) => `/${path.replace(/:\w+/g, 'some-id')}`);
    expect(written.length).toBeGreaterThan(2);
    expect(written.filter(path => !PAGES[side].some(p => p.test(path)))).toEqual([]);
  });
  it('drops a slash at the end, and never sends anyone to another site', async () => {
    const { ask } = await door();
    const got = await ask('GET', '/works/low-tide/?a=1');
    expect([got.status, got.headers.location]).toEqual([308, '/works/low-tide?a=1']);
    for (const path of ['//evil.example/', '/\\evil.example/', '/%2fevil.example/']) expect((await ask('GET', path)).headers.location).toBeUndefined();
  });
});

describe('settings', () => {
  const good = { SIDE: 'all', GALLERY_URL: 'http://127.0.0.1:8081', ORDERS_URL: 'http://127.0.0.1:8082', SERVICE_KEY: KEY };
  it('lists everything that is missing at once', () => {
    expect(() => readSettings({}, '')).toThrow(/SIDE must[\s\S]*GALLERY_URL is missing[\s\S]*ORDERS_URL is missing[\s\S]*SERVICE_KEY is missing/);
    expect(() => readSettings({ ...good, HOST: '0.0.0.0' }, '')).toThrow(/SHOP_URL is missing[\s\S]*STUDIO_URL is missing[\s\S]*OFFICE_URL is missing/);
  });
  it('refuses unsafe and mistyped values', () => {
    const wrong = (env: Record<string, string>) => { try { readSettings({ ...good, ...env }, ''); return ''; } catch (e) { return (e as Error).message; } };
    expect(wrong({})).toBe('');
    expect(wrong({ STUDIO_URL: 'http://studio.example.com' })).toContain('STUDIO_URL must start with https');
    expect(wrong({ SHOP_URL: 'https://shop.example.com/path' })).toContain('SHOP_URL must be an address');
    expect(wrong({ GALLERY_URL: 'file:///etc/passwd' })).toContain('GALLERY_URL must be an address');
    expect(wrong({ SERVICE_KEY: 'short' })).toContain('at least 24');
    expect(wrong({ SHOP_PORT: '80a' })).toContain('SHOP_PORT must be a port');
    expect(wrong({ TRUSTED_PROXIES: '10.0.0.0/8, all' })).toContain('"all"');
    expect(wrong({ TRUSTED_PROXIES: '10.0.0.0/' })).toContain('TRUSTED_PROXIES');
    expect(wrong({ DEMO: 'yes' })).toContain('DEMO must be');
    expect(wrong({ RATE_SCALE: '0' })).toContain('RATE_SCALE');
  });
  it('uses the usual ports on this machine', () => {
    const s = readSettings(good, '');
    expect(s.sides.map(x => x.origin)).toEqual(['http://127.0.0.1:8787', 'http://127.0.0.1:8788', 'http://127.0.0.1:8789']);
    expect([s.demo, s.host]).toEqual([false, '127.0.0.1']);
    expect(readSettings({ ...good, SIDE: 'studio', PORT: '9000', STUDIO_URL: 'https://studio.example.com' }, '').sides).toEqual([{ name: 'studio', port: 9000, origin: 'https://studio.example.com' }]);
  });
});

describe('the built site', () => {
  it('reads every file it knows the type of, and leaves the rest out', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'site-'));
    try {
      await mkdir(join(folder, 'assets'));
      await Promise.all([['index.html', INDEX], ['assets/a-1.css', 'a{}'.repeat(900)], ['.env', 'SECRET=1'], ['notes.md', 'x'], ['big.jpg', 'x'.repeat(2000)]].map(([n, t]) => writeFile(join(folder, n!), t!)));
      const files = await loadSite(folder);
      expect([...files.keys()].sort()).toEqual(['/assets/a-1.css', '/big.jpg', '/index.html']);
      expect(files.get('/assets/a-1.css')!.br!.length).toBeLessThan(200);
      expect(files.get('/big.jpg')!.br).toBeNull();
    } finally { await rm(folder, { recursive: true }); }
    expect((await loadSite('/nowhere/at/all')).size).toBe(0);
  });
});

describe('starting for real', () => {
  const main = fileURLToPath(new URL('../server/main.ts', import.meta.url));
  const run = (env: Record<string, string>) => {
    const child = spawn(process.execPath, [main], { env: { PATH: process.env.PATH, ...env } });
    const said = { out: '', err: '' };
    child.stdout.on('data', d => { said.out += d; }); child.stderr.on('data', d => { said.err += d; });
    return { child, said, ended: new Promise<number | null>(done => child.once('close', done)) };
  };
  it('stops with a readable list when it is not set up', async () => {
    const { said, ended } = run({});
    expect(await ended).toBe(1);
    expect(said.err).toMatch(/^The front door can't start yet\.\n {2}- SIDE must/);
    expect(said.err).not.toContain('    at ');
  });
  it('says when the pages are not built', async () => {
    const { said, ended } = run({ SIDE: 'studio', GALLERY_URL: 'http://127.0.0.1:1', ORDERS_URL: 'http://127.0.0.1:1', SERVICE_KEY: KEY, DIST: '/nowhere' });
    expect(await ended).toBe(1);
    expect(said.err).toContain('The studio is not built.');
  });
  it('serves the built pages, and stops when asked', async () => {
    const { url } = await stub('gallery'), dist = await mkdtemp(join(tmpdir(), 'dist-'));
    try {
      await mkdir(join(dist, 'shop'));
      await writeFile(join(dist, 'shop', 'index.html'), INDEX);
      const { child, said, ended } = run({ SIDE: 'shop', PORT: '18787', GALLERY_URL: url.origin, ORDERS_URL: url.origin, SERVICE_KEY: KEY, DIST: dist });
      await expect.poll(() => said.out + said.err, { timeout: 8000 }).toMatch(/listening/);
      const page = await fetch('http://127.0.0.1:18787/basket');
      expect([page.status, await page.text()]).toEqual([200, INDEX]);
      expect(await (await fetch('http://127.0.0.1:18787/api/settings')).json()).toEqual({ from: 'gallery' });
      child.kill('SIGTERM');
      expect(await ended).toBe(0);
    } finally { await rm(dist, { recursive: true }); }
  }, 10_000);
});
