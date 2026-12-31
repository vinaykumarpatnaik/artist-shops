import { afterEach, describe, expect, it } from 'vitest';
import { closeAll, door, json, KEY, TOKEN } from './server-kit.ts';

afterEach(closeAll);
const SIGNED = { 'Cf-Access-Jwt-Assertion': TOKEN };

describe('what each side can reach', () => {
  const never = ['/api/studio/works', '/api/office/orders', '/api/office/me', '/internal/holds', '/internal/people/a@example.com', '/actuator/health', '/actuator', '/api/demo/people', '/api/demo/sign-in', '/api', '/api/'];
  // The same addresses, dressed up so that a careless check lets them by and a helpful server understands them.
  const dressed = [
    '/api/%73tudio/works', '/api//studio/works', '//api/studio/works', '/api/./studio/works', '/api/works/../studio/works', '/api/works/%2e%2e/studio/works', '/api/works/..%2fstudio/works', '/api/works/..;/studio/works',
    '/API/studio/works', '/api/Studio/works', '/api/studio/works/', '/api/studio/works;x=1', '/api\\studio\\works', '/%61pi/studio/works', '/%2Finternal/jwks', '/pictures/../internal/jwks', '/pictures/%2e%2e/internal/jwks', '/./internal/jwks',
    '/api/works%2f..%2fstudio', '/api/works/a%00', '/api/works/a%2Fb', '/internal%2fjwks', '/x/../api/studio/me',
  ];
  it.each([...never, ...dressed])('a shop visitor gets nothing from %s', async path => {
    const { ask, write, gallery, orders } = await door({ demo: true });
    const got = [await ask('GET', path, SIGNED), await write('POST', path, {}, SIGNED), await write('PUT', path, {}, SIGNED)];
    for (const a of got) expect(a.status).toBeGreaterThanOrEqual(400);
    expect([...gallery.heard, ...orders.heard]).toEqual([]);
  });
  it('does not take an address with a host in it as a way around', async () => {
    const { wire, gallery, port } = await door();
    expect(await wire(`GET http://127.0.0.1:${port}/api/studio/me HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: close\r\n\r\n`)).toMatch(/^HTTP\/1.1 404/);
    expect(gallery.heard).toEqual([]);
  });
  it('keeps the studio and the office apart', async () => {
    const studio = await door({ side: 'studio' }), office = await door({ side: 'office' });
    for (const path of ['/api/office/me', '/api/office/orders', '/api/orders/AAAAA-BBBBB', '/internal/jwks']) expect((await studio.ask('GET', path, SIGNED)).status).toBe(404);
    for (const path of ['/api/studio/me', '/api/studio/parcels', '/api/works', '/internal/jwks']) expect((await office.ask('GET', path, SIGNED)).status).toBe(404);
    expect([...studio.gallery.heard, ...studio.orders.heard, ...office.gallery.heard, ...office.orders.heard]).toEqual([]);
  });
  it('sends each request to the right service, words of the search included', async () => {
    const { ask, write, gallery, orders } = await door();
    expect((await ask('GET', '/api/works?q=calm%20sea&feeling=calm&feeling=cozy')).json()).toEqual({ from: 'gallery' });
    expect((await write('POST', '/api/quote', { lines: [] })).json()).toEqual({ from: 'orders' });
    expect(gallery.heard[0]).toMatchObject({ method: 'GET', url: '/api/works?q=calm%20sea&feeling=calm&feeling=cozy' });
    expect(orders.heard[0]).toMatchObject({ method: 'POST', url: '/api/quote', body: '{"lines":[]}' });
  });
  it('knows which methods an address takes', async () => {
    const { ask, write, orders } = await door();
    const wrong = await write('PUT', '/api/orders');
    expect([wrong.status, wrong.headers.allow]).toEqual([405, 'POST']);
    expect((await ask('DELETE', '/api/orders/AAAAA-BBBBB')).status).toBe(405);
    expect((await ask('OPTIONS', '/api/orders')).status).toBe(405);
    expect((await ask('TRACE', '/')).status).toBe(405);
    expect((await write('POST', '/')).status).toBe(405);
    expect(orders.heard).toEqual([]);
  });
});

describe('what the services are told', () => {
  it('adds the service key and drops everything the visitor made up', async () => {
    const { ask, gallery } = await door();
    await ask('GET', '/api/works', { 'X-Service-Key': 'guess', Authorization: 'Bearer x.y.z', Cookie: 'studio_session=x.y.z', 'X-Forwarded-For': '9.9.9.9', 'X-Order-Key': 'k', 'X-Request-Id': 'mine', Forwarded: 'for=1' });
    const { headers } = gallery.heard[0]!;
    expect(headers['x-service-key']).toBe(KEY);
    expect(headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    for (const name of ['authorization', 'cookie', 'x-forwarded-for', 'x-order-key', 'forwarded', 'origin', 'user-agent']) expect(headers[name]).toBeUndefined();
  });
  it("passes on the buyer's order key where it belongs", async () => {
    const { ask, write, orders } = await door();
    await ask('GET', '/api/orders/7KQ2M-X9D4T', { 'X-Order-Key': 'abc' });
    await write('POST', '/api/orders/7KQ2M-X9D4T/cancel', {}, { 'X-Order-Key': 'abc' });
    await write('POST', '/api/orders', {}, { 'X-Order-Key': 'abc' });
    expect(orders.heard.map(h => h.headers['x-order-key'])).toEqual(['abc', 'abc', undefined]);
  });
  it('passes on the sign-in as a bearer token, and asks for one first', async () => {
    const { ask, gallery } = await door({ side: 'studio' });
    const out = await ask('GET', '/api/studio/me', { Authorization: 'Bearer x.y.z' });
    expect([out.status, out.json().code]).toEqual([401, 'sign_in']);
    expect(gallery.heard).toEqual([]);
    await ask('GET', '/api/studio/me', SIGNED);
    expect(gallery.heard[0]!.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(gallery.heard[0]!.headers['cf-access-jwt-assertion']).toBeUndefined();
  });
  it('opens the settings without a sign-in, so the sign-in page has the shop\'s name', async () => {
    const { ask } = await door({ side: 'office' });
    expect((await ask('GET', '/api/settings')).status).toBe(200);
  });
});

describe('where a change comes from', () => {
  const body = '{}', type = { 'Content-Type': 'application/json' };
  it.each(['studio', 'office'] as const)('%s takes changes from its own pages only', async side => {
    const { ask, gallery, origin, port } = await door({ side });
    const path = side === 'studio' ? '/api/studio/works' : '/api/office/artists', signed = { ...type, ...SIGNED };
    const no: Record<string, string>[] = [
      {}, { Origin: 'https://evil.example' }, { Origin: 'null' }, { Origin: '' }, { Origin: `${origin}.evil.example` }, { Origin: `http://127.0.0.1:${port + 1}` }, { Origin: origin.replace('http:', 'https:') },
      { 'Sec-Fetch-Site': 'cross-site' }, { 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': 'none' }, { Origin: origin, 'Sec-Fetch-Site': 'cross-site' }, { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' },
    ];
    for (const headers of no) expect((await ask('POST', path, { ...signed, ...headers }, body)).status, JSON.stringify(headers)).toBe(403);
    expect(gallery.heard).toEqual([]);
    const yes: Record<string, string>[] = [{ Origin: origin }, { 'Sec-Fetch-Site': 'same-origin' }, { Origin: origin, 'Sec-Fetch-Site': 'same-origin' }];
    for (const headers of yes) expect((await ask('POST', path, { ...signed, ...headers }, body)).status).toBe(200);
  });
  it('the shop refuses other sites and takes a plain client, which has no sign-in to borrow', async () => {
    const { ask } = await door();
    expect((await ask('POST', '/api/quote', { ...type, Origin: 'https://evil.example' }, body)).status).toBe(403);
    expect((await ask('POST', '/api/quote', { ...type, 'Sec-Fetch-Site': 'same-site' }, body)).status).toBe(403);
    expect((await ask('POST', '/api/quote', type, body)).status).toBe(200);
  });
  it('the signed-in sides refuse to be read by another site too', async () => {
    const { ask, gallery } = await door({ side: 'office' });
    expect((await ask('GET', '/api/office/me', { ...SIGNED, 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403);
    expect(gallery.heard).toEqual([]);
  });
  it('answers to its own name only', async () => {
    const { ask, port } = await door();
    expect((await ask('GET', '/', { Host: 'evil.example' })).status).toBe(421);
    expect((await ask('GET', '/api/works', { Host: `evil.example:${port}` })).status).toBe(421);
    expect((await ask('GET', '/', { Host: `localhost:${port}` })).status).toBe(200);
    expect((await ask('GET', '/healthz', { Host: 'anything' })).status).toBe(200);
  });
});

describe('sign-in for the practice shop', () => {
  it('swaps an email for a cookie the page cannot read, and never shows the token', async () => {
    const { write, ask, gallery } = await door({ side: 'studio', demo: true });
    gallery.state.reply = json({ token: TOKEN });
    const got = await write('POST', '/sign-in', { email: 'iris@example.com' });
    expect(got.json()).toEqual({ ok: true });
    expect(got.headers['set-cookie']).toEqual([`studio_session=${TOKEN}; Max-Age=28800; Path=/; HttpOnly; SameSite=Strict`]);
    expect(gallery.heard[0]).toMatchObject({ url: '/api/demo/sign-in', body: '{"email":"iris@example.com"}' });
    await ask('GET', '/api/studio/me', { Cookie: `other=1; studio_session=${TOKEN}` });
    expect(gallery.heard[1]!.headers.authorization).toBe(`Bearer ${TOKEN}`);
    // The office on the same machine has its own cookie.
    expect((await ask('GET', '/api/studio/me', { Cookie: `office_session=${TOKEN}` })).status).toBe(401);
  });
  it('locks the cookie to https and this address everywhere but on this machine', async () => {
    const { write, gallery } = await door({ side: 'office', demo: true, origin: 'https://office.example.com' });
    gallery.state.reply = json({ token: TOKEN });
    expect((await write('POST', '/sign-in', {})).headers['set-cookie']).toEqual([`__Host-office_session=${TOKEN}; Max-Age=28800; Path=/; HttpOnly; SameSite=Strict; Secure`]);
    expect((await write('POST', '/sign-out')).headers['set-cookie']).toEqual(['__Host-office_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict; Secure']);
  });
  it('checks where sign-in and sign-out come from', async () => {
    const { ask, gallery } = await door({ side: 'studio', demo: true });
    for (const path of ['/sign-in', '/sign-out']) for (const headers of [{}, { Origin: 'https://evil.example' }, { 'Sec-Fetch-Site': 'cross-site' }] as Record<string, string>[]) {
      const got = await ask('POST', path, { 'Content-Type': 'application/json', ...headers }, '{}');
      expect([got.status, got.headers['set-cookie']]).toEqual([403, undefined]);
    }
    expect(gallery.heard).toEqual([]);
  });
  it('is not there at all outside the practice shop, and neither is its cookie', async () => {
    const { write, ask, gallery } = await door({ side: 'studio' });
    expect((await write('POST', '/sign-in', { email: 'iris@example.com' })).status).toBe(404);
    expect((await ask('GET', '/api/demo/people')).status).toBe(404);
    expect((await ask('GET', '/api/studio/me', { Cookie: `studio_session=${TOKEN}` })).status).toBe(401);
    expect(gallery.heard).toEqual([]);
    const shop = await door({ demo: true });
    expect((await shop.write('POST', '/sign-in', {})).status).toBe(405);
  });
  it('passes on a clear no, and refuses a token that could break out of the cookie', async () => {
    const { write, gallery } = await door({ side: 'studio', demo: true });
    gallery.state.reply = json({ code: 'not_found', message: 'That person was not found.' }, 404);
    const no = await write('POST', '/sign-in', { email: 'who@example.com' });
    expect([no.status, no.json().code]).toEqual([404, 'not_found']);
    gallery.state.reply = json({ token: 'a.b.c; Domain=example.com' });
    const odd = await write('POST', '/sign-in', {});
    expect([odd.status, odd.headers['set-cookie']]).toEqual([502, undefined]);
  });
});
