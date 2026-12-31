import { connect as dial } from 'node:net';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { Limits, visitor } from '../server/limits.ts';
import { closeAll, door, INDEX, json, TOKEN } from './server-kit.ts';

afterEach(closeAll);

describe('bodies', () => {
  it('takes 64 KB, and more only for pictures', async () => {
    const shop = await door();
    expect((await shop.write('POST', '/api/quote', 'x'.repeat(64 * 1024 - 2))).status).toBe(200);
    const big = await shop.write('POST', '/api/quote', 'x'.repeat(64 * 1024));
    expect([big.status, big.json().code]).toEqual([413, 'too_large']);
    expect(shop.orders.heard).toHaveLength(1);
    const studio = await door({ side: 'studio' }), signed = { 'Cf-Access-Jwt-Assertion': TOKEN };
    expect((await studio.write('POST', '/api/studio/pictures', { data: 'x'.repeat(1_000_000) }, signed)).status).toBe(200);
    expect((await studio.write('POST', '/api/studio/pictures', { data: 'x'.repeat(1_200_000) }, signed)).status).toBe(413);
    expect((await studio.write('POST', '/api/studio/works', { words: 'x'.repeat(70_000) }, signed)).status).toBe(413);
  });
  it('stops an upload that never says its size, while it is still coming', async () => {
    const { port, orders, origin } = await door();
    const got = await new Promise<string>((done, fail) => {
      let text = '';
      const line = dial(port, '127.0.0.1', () => {
        line.write(`POST /api/orders HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: ${origin}\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n`);
        const more = setInterval(() => { if (line.writable) line.write(`4000\r\n${'x'.repeat(0x4000)}\r\n`); }, 2);
        line.on('close', () => { clearInterval(more); done(text); });
      });
      line.on('data', d => { text += d.toString(); }).on('error', e => { if ((e as { code?: string }).code !== 'EPIPE' && (e as { code?: string }).code !== 'ECONNRESET') fail(e); });
    });
    expect(got).toMatch(/^HTTP\/1.1 413/);
    expect(orders.heard).toEqual([]);
  });
  it('takes JSON only', async () => {
    const { ask, origin, orders } = await door();
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', '', 'application/jsonp']) expect((await ask('POST', '/api/quote', { Origin: origin, ...(type ? { 'Content-Type': type } : {}) }, '{}')).status).toBe(415);
    expect(orders.heard).toEqual([]);
  });
  it('refuses a request whose end is unclear', async () => {
    const { wire, port, orders } = await door();
    expect(await wire(`POST /api/quote HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: 5\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\nGET /internal/jwks HTTP/1.1\r\n\r\n`)).toMatch(/^HTTP\/1.1 400/);
    expect(orders.heard).toEqual([]);
  });
});

describe('too many requests', () => {
  it('is strict about guessing order numbers, and says how long to wait', async () => {
    const { write, orders } = await door();
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await write('POST', '/api/orders/find', { number: 'x', email: 'y' })).status);
    expect(codes).toEqual([...Array<number>(10).fill(200), 429]);
    const no = await write('POST', '/api/orders/find', {});
    expect(Number(no.headers['retry-after'])).toBeGreaterThan(0);
    expect(no.json().message).toMatch(/Wait \d+ seconds? and try again\./);
    expect(orders.heard).toHaveLength(10);
    expect((await write('POST', '/api/quote', {})).status).toBe(200);
  });
  it('limits sign-in and changes', async () => {
    const { write } = await door({ side: 'studio', demo: true, rateScale: 0.1 }), signed = { 'Cf-Access-Jwt-Assertion': TOKEN };
    expect((await write('POST', '/sign-out')).status).toBe(200);
    expect((await write('POST', '/sign-in', {})).status).toBe(429);
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await write('POST', '/api/studio/draft', {}, signed)).status);
    expect(codes.at(-1)).toBe(429);
  });
  it('believes a forwarded address from a trusted proxy only', async () => {
    const burst = async (proxies: string[], chain: (i: number) => string) => {
      const { write } = await door({ rateScale: 0.1, proxies });
      const codes = [];
      for (let i = 0; i < 3; i++) codes.push((await write('POST', '/api/orders/find', {}, { 'X-Forwarded-For': chain(i) })).status);
      return codes;
    };
    expect(await burst([], i => `10.0.0.${i}`)).toEqual([200, 429, 429]);
    expect(await burst(['127.0.0.1'], i => `10.0.0.${i}`)).toEqual([200, 200, 200]);
    // The visitor made up everything left of what the proxy added.
    expect(await burst(['127.0.0.1'], i => `10.0.0.${i}, 203.0.113.7`)).toEqual([200, 429, 429]);
    expect(await burst(['127.0.0.1', '203.0.113.7'], i => `10.0.0.${i}, 203.0.113.7`)).toEqual([200, 200, 200]);
    expect(await burst(['127.0.0.1'], i => `nonsense${i}`)).toEqual([200, 429, 429]);
  });
  it('refills evenly and counts one IPv6 home as one visitor', () => {
    let now = 0;
    const limits = new Limits(1, () => now);
    for (let i = 0; i < 10; i++) expect(limits.take('find', '2001:db8::1')).toBe(0);
    expect(limits.take('find', '2001:db8:0:0:ffff::9')).toBe(6);
    expect(limits.take('find', '2001:db8:0:1::1')).toBe(0);
    now = 6000;
    expect(limits.take('find', '2001:db8::1')).toBe(0);
    expect(limits.take('find', '2001:db8::1')).toBe(6);
    expect([visitor('::1'), visitor('2001:DB8::'), visitor('10.0.0.1')]).toEqual(['0:0:0:0', '2001:db8:0:0', '10.0.0.1']);
  });
});

describe('services that fail', () => {
  it('says so cleanly when a service is down', async () => {
    const { ask, write, logs } = await door({ gallery: new URL('http://127.0.0.1:1') });
    const got = await ask('GET', '/api/works');
    expect([got.status, got.json()]).toEqual([502, { code: 'no_answer', message: 'The shop is not answering right now. Try again in a minute.' }]);
    expect(got.headers['cache-control']).toBe('no-store');
    expect((await write('POST', '/api/quote')).status).toBe(200);
    expect(logs).toContainEqual(expect.objectContaining({ level: 'warn', service: 'gallery', problem: 'ECONNREFUSED' }));
  });
  it('does not wait forever', async () => {
    const { write, orders } = await door({ patience: 80 });
    orders.state.reply = () => {};
    expect((await write('POST', '/api/orders')).status).toBe(502);
  });
  it('cuts an answer that stops halfway, so nobody takes half for whole', async () => {
    const { ask, orders } = await door({ patience: 80 });
    orders.state.reply = (_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': 100 }); res.write('{"half":'); };
    await expect(ask('GET', '/api/orders/AAAAA-BBBBB')).rejects.toThrow();
  });
  it('turns answers that are not JSON into ones the pages understand', async () => {
    const { ask, gallery, logs } = await door();
    const say = (status: number, type?: string) => { gallery.state.reply = (_req, res) => { res.writeHead(status, type ? { 'Content-Type': type } : {}); res.end('<h1>stack trace</h1>'); }; };
    say(500, 'text/html'); expect((await ask('GET', '/api/works')).text).not.toContain('stack');
    say(400, 'text/html'); expect((await ask('GET', '/api/works')).status).toBe(400);
    say(200, 'text/html'); expect((await ask('GET', '/api/works')).status).toBe(502);
    say(403); expect((await ask('GET', '/api/works')).status).toBe(502);
    expect(logs.filter(l => l.level === 'error')).toHaveLength(3);
  });
  it('passes problems from the services on untouched', async () => {
    const { write, orders } = await door(), said = { code: 'changed', message: 'The total changed.', quote: { total: 5 } };
    orders.state.reply = json(said, 409);
    const got = await write('POST', '/api/orders');
    expect([got.status, got.json()]).toEqual([409, said]);
  });
  it('logs the shape of a request and nothing about who sent it', async () => {
    const { ask, logs } = await door();
    await ask('GET', '/api/orders/7KQ2M-X9D4T?q=secret', { 'X-Order-Key': 'abcdef' });
    await expect.poll(() => logs.length).toBe(1);
    expect(logs[0]).toMatchObject({ method: 'GET', what: '/api/orders/{id}', status: 200 });
    expect(JSON.stringify(logs)).not.toMatch(/7KQ2M|secret|abcdef|127\.0\.0\.1/);
  });
});

describe('what the browser gets', () => {
  const big = `console.log("${'wall '.repeat(2000)}")`, files = { '/assets/app-1a2b3c.js': big, '/theme.js': 'theme()' };
  it('puts the safety headers on everything', async () => {
    const { ask } = await door({ files });
    for (const path of ['/', '/nothing-here', '/api/works', '/api/nothing', '/assets/app-1a2b3c.js', '/assets/gone.js']) {
      const { headers } = await ask('GET', path);
      expect(headers['content-security-policy']).toBe("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'same-origin' });
      expect(headers['strict-transport-security']).toBeUndefined();
      expect(headers['x-powered-by']).toBeUndefined();
    }
    const safe = await door({ side: 'office', origin: 'https://office.example.com' }), { headers } = await safe.ask('GET', '/');
    expect([headers['strict-transport-security'], headers['x-robots-tag']]).toEqual(['max-age=31536000', 'noindex, nofollow']);
  });
  it('keeps hashed files for good, asks again for pages, and never keeps answers', async () => {
    const { ask } = await door({ files });
    const cache = async (path: string) => (await ask('GET', path)).headers['cache-control'];
    expect(await cache('/assets/app-1a2b3c.js')).toBe('public, max-age=31536000, immutable');
    expect(await cache('/theme.js')).toBe('no-cache');
    expect(await cache('/')).toBe('no-cache');
    expect(await cache('/api/works')).toBe('no-store');
    expect(await cache('/assets/gone.js')).toBe('no-store');
  });
  it('compresses for browsers that can read it', async () => {
    const { ask, gallery } = await door({ files }), path = '/assets/app-1a2b3c.js';
    const br = await ask('GET', path, { 'Accept-Encoding': 'gzip, br' }), gz = await ask('GET', path, { 'Accept-Encoding': 'gzip, br;q=0' }), plain = await ask('GET', path);
    expect([br.headers['content-encoding'], gz.headers['content-encoding'], plain.headers['content-encoding']]).toEqual(['br', 'gzip', undefined]);
    expect([brotliDecompressSync(br.raw).toString(), gunzipSync(gz.raw).toString(), plain.text]).toEqual([big, big, big]);
    expect(br.headers.vary).toBe('Accept-Encoding');
    gallery.state.reply = json({ words: big });
    const list = await ask('GET', '/api/works', { 'Accept-Encoding': 'br' });
    expect(JSON.parse(brotliDecompressSync(list.raw).toString())).toEqual({ words: big });
  });
  it('answers 304 when the browser already has it, and HEAD without a body', async () => {
    const { ask, gallery } = await door({ files }), first = await ask('GET', '/theme.js');
    const again = await ask('GET', '/theme.js', { 'If-None-Match': `"x", W/${first.headers.etag}` });
    expect([again.status, again.raw.length, again.headers.etag]).toEqual([304, 0, first.headers.etag]);
    const head = await ask('HEAD', '/');
    expect([head.status, head.raw.length, head.headers['content-length']]).toEqual([200, 0, String(INDEX.length)]);
    expect((await ask('HEAD', '/api/works')).status).toBe(200);
    expect(gallery.heard[0]!.method).toBe('HEAD');
  });
  it('keeps pictures for good, and only takes them from the picture address', async () => {
    const { ask, gallery } = await door(), path = `/pictures/${'0a'.repeat(16)}.jpg`;
    gallery.state.reply = (_req, res) => { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); res.end('jpeg'); };
    const got = await ask('GET', path);
    expect([got.status, got.headers['content-type'], got.headers['cache-control']]).toEqual([200, 'image/jpeg', 'public, max-age=31536000, immutable']);
    expect((await ask('GET', '/api/works')).status).toBe(502);
    gallery.state.reply = json({ code: 'not_found', message: 'No.' }, 404);
    const gone = await ask('GET', path);
    expect([gone.status, gone.headers['cache-control']]).toEqual([404, 'no-store']);
    expect((await ask('GET', '/pictures/x.jpg')).status).toBe(404);
  });
  it.each(['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/etc/passwd', '/assets/../../server/main.ts', '/assets/..\\..\\x', '/.env', '/index.html', '/assets', '/etc/passwd%00.js'])('never leaves the site for %s', async path => {
    const { ask } = await door({ files });
    expect((await ask('GET', path)).status).toBe(404);
  });
});
