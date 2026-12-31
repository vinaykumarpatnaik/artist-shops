import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import demoData from '../../contract/demo.json';
import cases from '../../contract/pricing-cases.json';
import { price, type Item } from '../src/demo/pricing.ts';
import { PAST } from '../src/demo/seed.ts';
import { startService, type Service } from '../src/demo/service.ts';
import { SETTINGS } from '../src/demo/settings.ts';
import type { SideName } from '../src/demo/state.ts';
import type { Tab } from '../src/demo/tab.ts';
import { ApiError, createApi, type Api } from '../src/shared/api.ts';
import type { Artist, DeliveryWay, Draft, Found, Me, OfficeArtist, OfficeSales, Order, OrderRequest, Page, Quote, StudioParcel, StudioSales, Work } from '../src/shared/types.ts';

const NOW = Date.UTC(2026, 11, 30, 20), DAY = 86_400_000;
let clock = NOW, tab: Tab, service: Service;
function memoryTab(): Tab { const m = new Map<string, string>(); return { get: n => m.get(n) ?? null, set: (n, t) => void m.set(n, t), clear: () => m.clear() }; }
const side = (name: SideName): Api => createApi((path, init) => service.answer(name, path, init));
const shop = side('shop'), studio = side('studio'), office = side('office');
const refused = async (work: Promise<unknown>) => { const e = await work.then(() => null, (x: unknown) => x); expect(e).toBeInstanceOf(ApiError); return e as ApiError; };
beforeEach(() => { clock = NOW; tab = memoryTab(); service = startService(tab, () => clock); });

const ADDRESS = { street: '5 Pocket Lane', more: '', city: 'Portland', region: 'OR', postcode: '97205', country: 'US' };
async function request(skus: [string, number][], more: Partial<OrderRequest> = {}): Promise<OrderRequest> {
  const lines = skus.map(([sku, qty]) => ({ sku, qty })), delivery = more.delivery ?? 'post', { total } = await shop.post<Quote>('/api/quote', { lines, delivery });
  return { key: 'a-checkout-key-0001', lines, delivery, total, pay: 'approve', customer: { name: 'Robin Example', email: 'Robin@Example.com', note: '', address: ADDRESS }, ...more };
}
type Placed = { order: Order; access: string };
const buy = async (skus: [string, number][], more: Partial<OrderRequest> = {}) => shop.post<Placed>('/api/orders', await request(skus, more));
const stockOf = async (id: string, sku: string) => (await shop.get<{ work: Work }>(`/api/works/${id}`)).work.choices.find(c => c.sku === sku)!.stock;

it('credits a made-up artist, in the same words as the real service', () => {
  expect(demoData.artists.some(a => SETTINGS.credit!.includes(a.name))).toBe(true);
  expect(readFileSync(new URL('../../services/gallery/src/main/resources/application-demo.yaml', import.meta.url), 'utf8')).toContain(`credit: ${SETTINGS.credit}\n`);
});

describe('pricing', () => {
  it.each(cases.cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const own = c as { maxLines?: number; maxEach?: number };
    const settings = { ...SETTINGS, taxRate: c.taxRate, maxLines: own.maxLines ?? cases.maxLines, maxEach: own.maxEach ?? cases.maxEach };
    const lines = c.lines as { sku: string; qty: number; artist?: string; title?: string; price?: number; stock?: number; gone?: boolean }[];
    const items = new Map(lines.filter(l => !l.gone).map((l): [string, Item] => [l.sku, { sku: l.sku, workId: l.sku, title: l.title!, label: '', image: '', artistId: l.artist!, artistName: l.artist!, price: l.price!, stock: l.stock! }]));
    const { parcels, problems, currency: _, ...sums } = price(lines.map(({ sku, qty }) => ({ sku, qty })), items, c.delivery as DeliveryWay | null, settings), { parcels: wanted, problems: wrong, ...total } = c.quote;
    expect(sums).toEqual(total);
    expect(parcels.map(({ artistId, artistName: _artist, lines: inside, ...p }) => ({ artist: artistId, skus: inside.map(l => l.sku), ...p }))).toEqual(wanted);
    expect(problems).toHaveLength(wrong.length);
    expect(problems).toMatchObject(wrong);
  });
});

it('sells, packs, sends, refunds and counts', async () => {
  const found = await shop.get<Found>('/api/works?q=calm');
  expect(found.total).toBeGreaterThan(0);
  expect(found.results[0]!.why).not.toBe('');
  const before = await studio.get<StudioSales>('/api/studio/sales'), wide = await office.get<OfficeSales>('/api/office/sales');

  const { order, access } = await buy([['PULL-01-P', 2], ['TOMATO-01-P', 1]]);
  expect(order).toMatchObject({ state: 'paid', goods: 26400, delivery: 900, tax: 2112, total: 29412, customer: { email: 'robin@example.com' }, can: ['cancel'] });
  expect(order.parcels.map(p => p.artistId)).toEqual(['the-pull-under-the-pier', 'tomato-season'].map(id => demoData.works.find(w => w.id === id)!.artistId));
  expect(await stockOf('the-pull-under-the-pier', 'PULL-01-P')).toBe(39);

  const { items } = await studio.get<Page<StudioParcel>>('/api/studio/parcels?state=new'), mine = items[0]!, path = `/api/studio/parcels/${mine.id}`;
  expect(mine).toMatchObject({ orderId: order.id, can: ['cancel', 'pack'], fee: 1760, earns: 20240, customer: { name: 'Robin Example' } });
  expect(JSON.stringify(mine)).not.toContain('robin@example.com');
  // Someone else's parcel looks like one that does not exist.
  expect((await refused(studio.get(`/api/studio/parcels/${order.id}-2`))).status).toBe(404);

  const packed = (await studio.post<{ parcel: StudioParcel }>(`${path}/step`, { step: 'pack', version: mine.version })).parcel;
  expect(await refused(studio.post(`${path}/step`, { step: 'send', version: mine.version }))).toMatchObject({ status: 409, code: 'changed' });
  expect(await refused(studio.post(`${path}/step`, { step: 'deliver', version: packed.version }))).toMatchObject({ code: 'wrong_step', message: 'This parcel is packed now, so that is no longer possible.' });
  expect((await refused(shop.post(`/api/orders/${order.id}/cancel`, {}, { key: access }))).code).toBe('wrong_step');
  const sent = (await studio.post<{ parcel: StudioParcel }>(`${path}/step`, { step: 'send', version: packed.version, tracking: ' AB 12 ' })).parcel;
  expect((await refused(studio.post(`${path}/refund`, { amount: sent.total + 1, version: sent.version }))).fields.amount).toBe('Enter an amount above zero, up to $237.60.');
  const refunded = (await studio.post<{ parcel: StudioParcel }>(`${path}/refund`, { amount: 1250, version: sent.version })).parcel;
  expect(refunded).toMatchObject({ refunded: 1250, earns: 18990, tracking: 'AB 12' });
  expect(refunded.events.at(-1)).toMatchObject({ what: 'Refunded', note: '$12.50 given back by the artist.' });

  const after = await studio.get<StudioSales>('/api/studio/sales'), all = await office.get<OfficeSales>('/api/office/sales');
  expect(after.earned30 - before.earned30).toBe(18990);
  expect(after.days).toHaveLength(30);
  expect(after.days.at(-1)!.day).toBe('2026-12-30');
  expect([all.today - wide.today, all.sold30 - wide.sold30, all.fees30 - wide.fees30, all.orders30 - wide.orders30]).toEqual([28162, 28162, 2112, 1]);
  expect((await office.get<Page<Order>>(`/api/office/orders?q=${order.id.toLowerCase().replace('-', '')}`)).items.map(o => o.id)).toEqual([order.id]);

  // Coming back puts the pieces on the shelf again and gives back what was left.
  const back = (await studio.post<{ parcel: StudioParcel }>(`${path}/step`, { step: 'return', version: refunded.version, restock: true })).parcel;
  expect([back.state, back.refunded, back.earns]).toEqual(['returned', back.total, 0]);
  expect(await stockOf('the-pull-under-the-pier', 'PULL-01-P')).toBe(41);
});

describe('checkout', () => {
  it('makes one order from two presses, and refuses the key for anything else', async () => {
    const r = await request([['LAMP-01-O', 1]]), [a, b] = await Promise.all([shop.post<Placed>('/api/orders', r), shop.post<Placed>('/api/orders', r)]);
    expect(b).toEqual(a);
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-O')).toBe(0);
    expect((await refused(shop.post('/api/orders', { ...r, customer: { ...r.customer, name: 'Someone else' } }))).code).toBe('key_used');
    const late = await refused(shop.post('/api/orders', { ...r, key: 'a-checkout-key-0002' }));
    expect(late).toMatchObject({ status: 409, code: 'changed', body: { quote: { problems: [{ sku: 'LAMP-01-O', code: 'sold_out' }] } } });
  });

  it('answers a new total with the new prices and takes nothing', async () => {
    const r = await request([['LAMP-01-P', 1]]);
    expect(await refused(shop.post('/api/orders', { ...r, total: r.total - 1 }))).toMatchObject({ code: 'changed', body: { quote: { total: r.total } } });
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-P')).toBe(81);
  });

  it('leaves no trace of a declined payment, so the same key works again', async () => {
    const r = await request([['LAMP-01-P', 1]]);
    expect((await refused(shop.post('/api/orders', { ...r, pay: 'decline' }))).status).toBe(402);
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-P')).toBe(81);
    expect((await shop.post<Placed>('/api/orders', r)).order.state).toBe('paid');
  });

  it('waits for a yes, and gives up after 30 minutes', async () => {
    const yes = await buy([['LAMP-01-P', 1]], { pay: 'ask' }), no = await buy([['LAMP-01-P', 1]], { pay: 'ask', key: 'a-checkout-key-0002' }), late = await buy([['LAMP-01-P', 1]], { pay: 'ask', key: 'a-checkout-key-0003' });
    expect(yes.order).toMatchObject({ state: 'waiting', needsConfirm: true, can: ['confirm', 'cancel'] });
    const answer = (p: Placed, accept: boolean) => shop.post<{ order: Order }>(`/api/orders/${p.order.id}/confirm`, { accept }, { key: p.access });
    expect((await answer(yes, true)).order.state).toBe('paid');
    expect((await answer(no, false)).order).toMatchObject({ state: 'cancelled', refunded: 0, can: ['forget'] });
    clock += 31 * 60_000;
    expect((await refused(answer(late, true))).code).toBe('wrong_step');
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-P')).toBe(80);
  });

  it('says which details to fix', async () => {
    const r = await request([['LAMP-01-P', 1]]);
    const { status, fields } = await refused(shop.post('/api/orders', { ...r, customer: { name: ' ', email: 'robin', note: '', address: { ...ADDRESS, country: 'FR' } } }));
    expect([status, Object.keys(fields)]).toEqual([422, ['name', 'email', 'country']]);
  });

  it('opens an order with its key or its email only, and forgets the buyer when asked', async () => {
    const { order, access } = await buy([['LAMP-01-O', 1]]), path = `/api/orders/${order.id}`;
    expect((await refused(shop.get(path))).status).toBe(404);
    expect(await shop.post('/api/orders/find', { number: order.id.toLowerCase().replace('-', ' '), email: 'ROBIN@example.com' })).toEqual({ id: order.id, access });
    expect((await refused(shop.post('/api/orders/find', { number: order.id, email: 'other@example.com' }))).message).toContain('Check both');
    expect((await refused(shop.post(`${path}/forget`, {}, { key: access }))).code).toBe('wrong_step');
    const cancelled = (await shop.post<{ order: Order }>(`${path}/cancel`, {}, { key: access })).order;
    expect(cancelled).toMatchObject({ state: 'cancelled', refunded: order.total });
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-O')).toBe(1);
    expect((await shop.post<{ order: Order }>(`${path}/forget`, {}, { key: access })).order).toMatchObject({ forgotten: true, customer: { name: '', email: '', address: null }, can: [] });
    expect(tab.get('state')).not.toContain('robin@example.com');
  });
});

describe('studio', () => {
  const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 60, 0, 80, 1, 1, 0x11, 0, 0xff, 0xda));

  it('takes a work from words to the wall', async () => {
    const draft = await studio.post<Draft>('/api/studio/draft', { words: 'I painted this calm harbor in oil on linen. 12 x 16 inches, $300.' });
    expect(draft.work.kind).toBe('painting');
    const picture = await studio.post<{ image: string; width: number; height: number }>('/api/studio/pictures', { data: JPEG });
    expect(picture).toMatchObject({ width: 80, height: 60 });
    expect(service.picture(picture.image)).toBe(`data:image/jpeg;base64,${JPEG}`);
    expect((await refused(studio.post('/api/studio/pictures', { data: btoa('not a picture') }))).fields.image).toContain('JPEG');

    const fields = { title: 'Harbor, later', kind: 'painting', medium: 'Oil on linen', year: 2026, words: 'A calm harbor.', image: picture.image, alt: '', width: 305, height: 406, feelings: ['calm'], colors: ['blue'], subjects: ['Harbor', 'harbor'], choices: [{ sku: '', label: 'Original', width: 305, height: 406, price: 30000, stock: 1, edition: null }] };
    const { work } = await studio.post<{ work: Work }>('/api/studio/works', fields), path = `/api/studio/works/${work.id}`;
    expect(work).toMatchObject({ id: 'harbor-later', state: 'draft', artistName: 'Teodora Vasik', subjects: ['harbor'], choices: [{ sku: 'harbor-later-original' }] });
    expect((await refused(studio.post(`${path}/state`, { state: 'live', version: 1 }))).fields).toHaveProperty('alt');
    const better = (await studio.put<{ work: Work }>(path, { ...fields, alt: 'A harbor', choices: work.choices, version: 1 })).work;
    expect((await studio.post<{ work: Work }>(`${path}/state`, { state: 'live', version: better.version })).work.publishedAt).toBe(NOW);
    expect((await shop.get<Found>('/api/works?q=harbor&sort=new')).results[0]!.work.id).toBe('harbor-later');
    expect((await refused(studio.put(path, { ...fields, version: 1 }))).code).toBe('changed');

    await buy([['harbor-later-original', 1]]);
    expect((await refused(studio.put(path, { ...fields, alt: 'A harbor', choices: [{ ...fields.choices[0], label: 'Print' }], version: 3 }))).code).toBe('ordered');
    expect((await refused(studio.post('/api/studio/stock', { sku: 'harbor-later-original', change: -1 }))).code).toBe('too_few');
    // Another artist can't touch it.
    await studio.post('/sign-in', { email: 'seun@pretend.example' });
    expect((await refused(studio.get(path))).status).toBe(404);
  });

  it('signs people in and out, each side on its own', async () => {
    expect(await studio.get<Me>('/api/studio/me')).toMatchObject({ role: 'artist', artistId: 'teodora-vasik' });
    expect(await office.get<Me>('/api/office/me')).toMatchObject({ role: 'owner' });
    expect((await refused(studio.get('/api/office/sales'))).status).toBe(403);
    expect((await refused(shop.get('/api/studio/me'))).status).toBe(401);
    await studio.post('/sign-out');
    expect((await refused(studio.get('/api/studio/sales'))).status).toBe(401);
    expect((await office.get<Me>('/api/office/me')).role).toBe('owner');
    expect((await studio.get<{ people: Me[] }>('/api/demo/people')).people.map(p => p.role)).toEqual(['owner', ...Array(6).fill('artist')]);
  });

  it('changes a page once, and shows the new name everywhere', async () => {
    const { artist } = await studio.get<{ artist: Artist }>('/api/studio/page'), next = { ...artist, name: 'Teodora V.' };
    await studio.put('/api/studio/page', next);
    expect((await refused(studio.put('/api/studio/page', next))).code).toBe('changed');
    expect((await shop.get<{ work: Work }>('/api/works/red-tide-line')).work.artistName).toBe('Teodora V.');
  });
});

it('lets the owner add, hide and staff an artist', async () => {
  const { artist } = await office.post<{ artist: Artist }>('/api/office/artists', { name: 'Ño Example', place: '', people: ['new@pretend.example'] });
  expect(artist.id).toBe('no-example');
  await studio.post('/sign-in', { email: 'new@pretend.example' });
  expect((await studio.get<{ works: Work[] }>('/api/studio/works')).works).toEqual([]);
  const { artists } = await office.get<{ artists: OfficeArtist[] }>('/api/office/artists'), seun = artists.find(a => a.id === 'seun-brandvold')!, path = '/api/office/artists/seun-brandvold';
  expect((await refused(office.put(path, { ...seun, people: ['new@pretend.example'] }))).fields.people).toContain('already signs in');
  await office.put(path, { ...seun, active: false });
  expect((await refused(shop.get('/api/artists/seun-brandvold'))).status).toBe(404);
  expect((await shop.post<Quote>('/api/quote', { lines: [{ sku: 'MOON-01-S', qty: 1 }] })).problems[0]!.code).toBe('gone');
});

describe('what is there from the start', () => {
  it('is a month of believable orders, the same each time', async () => {
    const all: Order[] = [];
    for (let next: string | null = ''; next !== null;) { const page: Page<Order> = await office.get(`/api/office/orders?before=${next}`); all.push(...page.items); next = page.next; }
    expect(all).toHaveLength(PAST.length);
    expect(new Set(all.flatMap(o => o.parcels.map(p => p.state)))).toEqual(new Set(['new', 'packed', 'sent', 'delivered', 'cancelled', 'returned']));
    for (const o of all) {
      const times = o.parcels.flatMap(p => p.events.map(e => e.at));
      expect(Math.min(...times)).toBe(o.placedAt);
      expect(Math.max(...times)).toBeLessThanOrEqual(NOW);
      for (const p of o.parcels) expect(p.events.map(e => e.at)).toEqual(p.events.map(e => e.at).sort((a, b) => a - b));
      expect(NOW - o.placedAt).toBeLessThan(29 * DAY);
      expect(o.customer.email).toMatch(/@example\.com$/);
    }
    const again = startService(memoryTab(), () => NOW), twin = await createApi((p, i) => again.answer('office', p, i)).get<Page<Order>>('/api/office/orders');
    expect(twin.items).toEqual(all.slice(0, 25));
    const sales = await office.get<OfficeSales>('/api/office/sales');
    expect(sales.late.length).toBeGreaterThan(0);
    expect(sales.today).toBeGreaterThan(0);
    expect((await studio.get<StudioSales>('/api/studio/sales')).toSend).toBeGreaterThan(1);
  });

  it('agrees with the stock in demo.json', () => {
    const gone = new Map<string, number>(), choices = new Map(demoData.works.flatMap(w => w.choices.map(c => [c.sku, { ...c, publishedAt: w.publishedAt }])));
    for (const p of PAST) if (!/cancelled|returned/.test(p.ends)) for (const l of p.skus.split(' ')) { const [sku = '', qty = '1'] = l.split('*'); gone.set(sku, (gone.get(sku) ?? 0) + Number(qty)); }
    for (const [sku, n] of gone) { const c = choices.get(sku)!; expect(n, sku).toBeLessThanOrEqual((c.edition ?? 1) - c.stock); expect(c.publishedAt, sku).not.toBeNull(); }
  });

  it('comes back after a reload, and starts fresh when what was kept is broken', async () => {
    const { order, access } = await buy([['LAMP-01-O', 1]]);
    service = startService(tab, () => clock);
    expect((await shop.get<{ order: Order }>(`/api/orders/${order.id}`, { key: access })).order.id).toBe(order.id);
    tab.set('state', '{"orders":');
    service = startService(tab, () => clock);
    expect(await stockOf('the-lamp-stays-on', 'LAMP-01-O')).toBe(1);
  });
});

it('undoes a change that breaks half-way, and never asks the network', async () => {
  const asked = vi.fn(); vi.stubGlobal('fetch', asked);
  const { artists } = await office.get<{ artists: OfficeArtist[] }>('/api/office/artists');
  await refused(office.post('/api/office/artists', { name: 'Half Done', place: '', people: ['owner@pretend.example'] }));
  expect(await office.get('/api/office/artists')).toEqual({ artists });
  expect((await refused(shop.get('/api/nowhere'))).status).toBe(404);
  expect((await refused(shop.post('/api/quote', { lines: 'many' }))).code).toBe('check_request');
  expect(asked).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});
