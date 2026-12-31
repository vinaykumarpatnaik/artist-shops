// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApi } from '../src/shared/api.ts';
import { SideProvider, type Side } from '../src/shared/side.tsx';
import type { BasketLine, Found, Order, OrderRequest, Parcel, Quote, Settings, Work } from '../src/shared/types.ts';
import { ShopRoutes } from '../src/shop/index.tsx';

beforeAll(() => {
  window.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
});
afterEach(cleanup);

const settings: Settings = {
  name: 'Wallflower', demo: true, currency: 'USD', locale: 'en-US', timeZone: 'America/New_York', countries: ['US', 'CA'], taxName: 'Sales tax', taxRate: 800, maxLines: 10, maxEach: 3, credit: '© 2026 Mara Quill, a creator of many colors',
  delivery: [{ id: 'post', name: 'By post', note: 'Three to five days.', price: 900, freeFrom: 15000, address: true }, { id: 'collect', name: 'Collect', note: 'From the studio.', price: 0, freeFrom: null, address: false }],
};
const harbor: Work = {
  id: 'harbor-at-six', artistId: 'mara', artistName: 'Mara Quill', title: 'Harbor at six', kind: 'print', medium: 'Ink on cotton paper', year: 2026, words: 'The tide was out.', image: 'art/h.svg', alt: 'A gray harbor', width: 600, height: 400,
  feelings: ['calm'], colors: ['gray'], subjects: ['harbor'], state: 'live', publishedAt: 1, version: 1,
  choices: [{ sku: 'h-small', label: 'Small print', width: 300, height: 200, price: 4500, stock: 2, edition: 25 }, { sku: 'h-large', label: 'Large print', width: 600, height: 400, price: 9000, stock: 0, edition: 10 }],
};
const found = (more: Partial<Found> = {}): Found => ({ total: 1, page: 1, pages: 1, results: [{ work: harbor, why: 'Calm, as you asked' }], understood: [], ignored: [], ...more });

/** Totals that no adding up in the browser could produce, so a sum on the page can only have come from here. */
function quote(lines: BasketLine[], more: Partial<Quote> = {}): Quote {
  const l = lines.map(x => ({ sku: x.sku, workId: harbor.id, title: harbor.title, label: 'Small print', image: harbor.image, price: 4500, qty: x.qty, total: 7001 * x.qty }));
  return { parcels: l.length ? [{ artistId: 'mara', artistName: 'Mara Quill', lines: l, goods: 7001, delivery: 901, tax: 333, total: 8235, toFree: 1234 }] : [], count: lines.reduce((n, x) => n + x.qty, 0), goods: 7001, delivery: 901, tax: 333, total: 8235, currency: 'USD', problems: [], ...more };
}
const ID = '7KQ2M-X9D4T';
function order(more: Partial<Order> = {}, parcel: Partial<Parcel> = {}): Order {
  const q = quote([{ sku: 'h-small', qty: 1 }]).parcels[0]!;
  return {
    id: ID, state: 'paid', placedAt: 1_790_000_000_000, customer: { name: 'Ana Reyes', email: 'ana@example.com', note: '', address: null }, forgotten: false, deliveryId: 'post', deliveryName: 'By post', goods: 7001, delivery: 901, tax: 333, total: 8235, refunded: 0, currency: 'USD', needsConfirm: false,
    parcels: [{ id: `${ID}-1`, orderId: ID, artistId: 'mara', artistName: 'Mara Quill', state: 'new', version: 1, placedAt: 1, lines: q.lines, goods: 7001, delivery: 901, tax: 333, total: 8235, refunded: 0, tracking: '', events: [], can: [], ...parcel }],
    can: ['cancel'], ...more,
  };
}

type Answer = unknown | { status: number; body: unknown };
type Handler = (body: never, init: { path: string; key: string | null }) => Answer | Promise<Answer>;
const fail = (status: number, body: unknown) => ({ status, body });

function open(at: string, handlers: Record<string, Handler>, kept: Record<string, unknown> = {}) {
  const calls: { path: string; body: unknown; key: string | null }[] = [], store = new Map(Object.entries(kept).map(([k, v]) => [k, JSON.stringify(v)]));
  const api = createApi(async (path, init) => {
    const key = (init.headers as Record<string, string>)['X-Order-Key'] ?? null, body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ path, body, key });
    const handler = handlers[path.split('?')[0]!] ?? (path === '/api/quote' ? (b: { lines: BasketLine[] }) => quote(b.lines) : path.startsWith('/api/works') ? () => found() : () => fail(404, { code: 'not_found', message: 'Not found.' }));
    const answer = await handler(body as never, { path, key }) as { status?: number; body?: unknown };
    return typeof answer.status === 'number' ? new Response(JSON.stringify(answer.body), { status: answer.status }) : new Response(JSON.stringify(answer));
  });
  const keep: Side['keep'] = { get: <T,>(name: string) => JSON.parse(store.get(name) ?? 'null') as T | null, set: (name, value) => void store.set(name, JSON.stringify(value)) };
  const where = { now: '' };
  const Where = () => { const l = useLocation(); where.now = l.pathname + l.search; return null; };
  render(<MemoryRouter initialEntries={[at]}><SideProvider side={{ api, prefix: '', picture: i => `/${i}`, keep, settings }}><ShopRoutes /><Where /></SideProvider></MemoryRouter>);
  return { calls, where, kept: (name: string) => keep.get(name), to: (path: string) => calls.filter(c => c.path === path) };
}
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('searching', () => {
  it('goes from the home page to an address that holds the words', async () => {
    const { where, calls } = open('/', {});
    await screen.findByRole('link', { name: 'Harbor at six' });
    type('Say it in your own words', ' calm harbor ');
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() => expect(where.now).toBe('/works?q=calm+harbor'));
    await waitFor(() => expect(calls.at(-1)?.path).toBe('/api/works?q=calm+harbor'));
    expect(await screen.findByText('Calm, as you asked')).toBeTruthy();
  });

  it('takes one understood phrase out of the words and keeps the rest', async () => {
    const { where } = open('/works?q=calm+harbor+under+%24200&size=small&page=2', {
      '/api/works': () => found({ page: 2, pages: 3, understood: [{ type: 'feeling', value: 'calm', label: 'Calm', from: 'calm' }, { type: 'max', value: '20000', label: 'Up to $200', from: 'under $200' }], ignored: ['zorp'] }),
    });
    expect(await screen.findByText(/We left out “zorp”/)).toBeTruthy();
    press('Remove Up to $200');
    await waitFor(() => expect(where.now).toBe('/works?q=calm+harbor&size=small'));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('calm harbor');
  });

  it('offers what to loosen when nothing fits', async () => {
    open('/works?q=calm+gold&max=5000', { '/api/works': () => found({ total: 0, pages: 0, results: [], understood: [{ type: 'feeling', value: 'calm', label: 'Calm', from: 'calm' }] }) });
    expect(await screen.findByRole('heading', { name: 'Nothing fits all of that.' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Without “calm”' }).getAttribute('href')).toBe('/works?q=gold&max=5000');
    expect(screen.getByRole('link', { name: 'Any price' }).getAttribute('href')).toBe('/works?q=calm+gold');
  });
});

describe('the basket', () => {
  it('adds up to what is left, and says so', async () => {
    const { kept } = open('/works/harbor-at-six', { '/api/works/harbor-at-six': () => ({ work: harbor, artist: { id: 'mara', name: 'Mara Quill', place: 'Port Ellery', line: '', story: '', active: true, version: 1 }, more: [], alike: [] }) });
    expect(await screen.findByText('2 of 25 left')).toBeTruthy();
    press('Add to basket');
    expect(await screen.findByText('Harbor at six, Small print, is in your basket.')).toBeTruthy();
    press('Add one more');
    expect(kept('basket')).toEqual([{ sku: 'h-small', qty: 2 }]);
    expect(screen.queryByRole('button', { name: /Add/ })).toBeNull();
    expect(document.activeElement?.textContent).toMatch('Go to basket');
  });

  it('shows only sums from the quote', async () => {
    const { to } = open('/basket', {}, { basket: [{ sku: 'h-small', qty: 1 }, { sku: 'bad', qty: -4 }] });
    expect(await screen.findByText('$82.35')).toBeTruthy();
    expect(screen.getByText('$9.01')).toBeTruthy();
    expect(screen.getByText(/Add \$12\.34 more/)).toBeTruthy();
    press('One more');
    expect(await screen.findByText('$140.02')).toBeTruthy();
    expect(to('/api/quote').map(c => c.body)).toEqual([{ lines: [{ sku: 'h-small', qty: 1 }], delivery: 'post' }, { lines: [{ sku: 'h-small', qty: 2 }], delivery: 'post' }]);
  });

  it('puts a problem right with one press', async () => {
    const { kept } = open('/basket', { '/api/quote': (b: { lines: BasketLine[] }) => quote(b.lines, b.lines[0]!.qty > 1 ? { problems: [{ sku: 'h-small', code: 'fewer', message: 'Only 1 is left.', most: 1 }] } : {}) }, { basket: [{ sku: 'h-small', qty: 3 }] });
    expect(await screen.findByText('Only 1 is left.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Check out' })).toBeNull();
    press('Change to 1');
    expect(await screen.findByRole('link', { name: 'Check out' })).toBeTruthy();
    expect(kept('basket')).toEqual([{ sku: 'h-small', qty: 1 }]);
  });

  it('can still take out something the shop no longer knows', async () => {
    const { kept } = open('/basket', { '/api/quote': () => quote([], { problems: [{ sku: 'old', code: 'gone', message: 'This work is no longer sold.', most: 0 }] }) }, { basket: [{ sku: 'old', qty: 1 }] });
    await screen.findByText('This work is no longer sold.');
    press('Remove');
    expect(await screen.findByRole('heading', { name: 'Your basket is empty.' })).toBeTruthy();
    expect(kept('basket')).toEqual([]);
  });
});

describe('checkout', () => {
  const basket = { basket: [{ sku: 'h-small', qty: 1 }] };
  const fill = async () => { await screen.findByRole('button', { name: /Place the order/ }); type('Name', 'Ana Reyes'); type('Email', 'ana@example.com'); type('City', 'Duluth'); };
  const place = /Place the order for/;

  it('orders once however fast it is pressed, then shows the order', async () => {
    let answer!: (a: Answer) => void;
    const { to, where, kept } = open('/checkout', { '/api/orders': () => new Promise(r => { answer = r; }), [`/api/orders/${ID}`]: (_, { key }) => key === 'key1' ? { order: order() } : fail(404, {}) }, basket);
    await fill();
    press(place); fireEvent.submit(document.querySelector('form.split')!); 
    await waitFor(() => expect(answer).toBeTruthy());
    expect(to('/api/orders')).toHaveLength(1);
    expect(to('/api/orders')[0]!.body).toMatchObject({ total: 8235, delivery: 'post', pay: 'approve', customer: { name: 'Ana Reyes', address: { city: 'Duluth', country: 'US' } } });
    answer({ order: order(), access: 'key1' });
    expect(await screen.findByRole('heading', { name: 'It’s yours.' })).toBeTruthy();
    expect(document.querySelector('.fresh .dot')).toBeTruthy();
    expect(where.now).toBe(`/orders/${ID}`);
    expect([kept('basket'), kept('attempt')]).toEqual([[], null]);
    expect(kept('orders')).toMatchObject([{ id: ID, access: 'key1' }]);
  });

  it('puts the server’s words on the fields and goes to the first one', async () => {
    open('/checkout', { '/api/orders': () => fail(422, { code: 'check_fields', message: 'Some details need fixing.', fields: { email: 'Add an email like name@example.com.', 'address.street': 'Add your street and number.' } }) }, basket);
    await fill();
    press(place);
    expect(await screen.findByText('Add your street and number.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    type('Email', 'ana@example.org');
    expect(screen.queryByText('Add an email like name@example.com.')).toBeNull();
    expect((screen.getByLabelText('City') as HTMLInputElement).value).toBe('Duluth');
  });

  it('keeps everything and the same key when the connection drops', async () => {
    let tries = 0;
    const { to } = open('/checkout', { '/api/orders': () => { if (!tries++) throw new TypeError('network'); return { order: order(), access: 'key1' }; }, [`/api/orders/${ID}`]: () => ({ order: order() }) }, basket);
    await fill();
    press(place);
    expect(await screen.findByText(/No connection/)).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ana Reyes');
    press(place);
    await screen.findByRole('heading', { name: 'It’s yours.' });
    const [a, b] = to('/api/orders').map(c => c.body as OrderRequest);
    expect(b).toEqual(a);
  });

  it('keeps the key while the shop is still working on the first press', async () => {
    let tries = 0;
    const { to } = open('/checkout', { '/api/orders': () => tries++ ? { order: order(), access: 'key1' } : fail(409, { code: 'still_working', message: 'Your order is still being placed.' }), [`/api/orders/${ID}`]: () => ({ order: order() }) }, basket);
    await fill();
    press(place);
    await screen.findByText('Your order is still being placed.');
    press(place);
    await screen.findByRole('heading', { name: 'It’s yours.' });
    const [a, b] = to('/api/orders').map(c => c.body as OrderRequest);
    expect(b!.key).toBe(a!.key);
  });

  it('finds the first order when something was edited after a lost answer', async () => {
    let tries = 0;
    const { to } = open('/checkout', {
      '/api/orders': (b: OrderRequest) => { if (!tries++) throw new TypeError('network'); return b.customer.name === 'Ana Reyes' ? { order: order(), access: 'key1' } : fail(409, { code: 'key_used', message: 'Used.' }); },
      [`/api/orders/${ID}`]: () => ({ order: order() }),
    } as unknown as Record<string, Handler>, basket);
    await fill();
    press(place);
    await screen.findByText(/No connection/);
    type('Name', 'Ana R.');
    press(place);
    await screen.findByRole('heading', { name: 'It’s yours.' });
    const keys = to('/api/orders').map(c => (c.body as OrderRequest).key);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it('settles an unanswered try from before a reload', async () => {
    const attempt: OrderRequest = { key: 'k-1', lines: basket.basket, delivery: 'post', customer: { name: 'Ana', email: 'ana@example.com', note: '', address: null }, total: 8235, pay: 'approve' };
    const { to } = open('/checkout', { '/api/orders': () => ({ order: order(), access: 'key1' }), [`/api/orders/${ID}`]: () => ({ order: order() }) }, { ...basket, attempt });
    await screen.findByRole('heading', { name: 'Did your order arrive?' });
    expect(to('/api/orders')).toHaveLength(0);
    press('Send it again');
    await screen.findByRole('heading', { name: 'It’s yours.' });
    expect(to('/api/orders')[0]!.body).toEqual(attempt);
  });

  it('says what changed, orders nothing, and asks again with the new total', async () => {
    let tries = 0;
    const dearer = quote([{ sku: 'h-small', qty: 1 }], { total: 9000 });
    dearer.parcels[0]!.lines[0]!.price = 5000;
    const { to } = open('/checkout', { '/api/orders': () => tries++ ? { order: order(), access: 'key1' } : fail(409, { code: 'changed', message: 'Changed.', quote: dearer }), [`/api/orders/${ID}`]: () => ({ order: order() }) }, basket);
    await fill();
    press(place);
    expect(await screen.findByText('Harbor at six is now $50. It was $45.')).toBeTruthy();
    expect(screen.getByText('The total is now $90. It was $82.35.')).toBeTruthy();
    press('Place the order for $90');
    await screen.findByRole('heading', { name: 'It’s yours.' });
    const [a, b] = to('/api/orders').map(c => c.body as OrderRequest);
    expect(b!.total).toBe(9000);
    expect(b!.key).not.toBe(a!.key);
  });

  it('asks for no address when the buyer collects', async () => {
    const { to } = open('/checkout', { '/api/orders': () => fail(402, { code: 'declined', message: 'The bank said no. Choose another answer.' }) }, basket);
    await fill();
    fireEvent.click(screen.getByRole('radio', { name: /Collect/ }));
    expect(screen.queryByLabelText('City')).toBeNull();
    await waitFor(() => expect(to('/api/quote').at(-1)?.body).toMatchObject({ delivery: 'collect' }));
    await waitFor(() => expect(screen.getByRole('button', { name: place }).getAttribute('aria-disabled')).toBeNull());
    press(place);
    expect(await screen.findByText('The bank said no. Choose another answer.')).toBeTruthy();
    expect(to('/api/orders')[0]!.body).toMatchObject({ customer: { address: null } });
  });
});

describe('an order', () => {
  const orders = [{ id: ID, access: 'key1', at: 1 }], at = `/orders/${ID}`, api = `/api/orders/${ID}`;

  it('asks before canceling, then shows it', async () => {
    const { to } = open(at, { [api]: () => ({ order: order() }), [`${api}/cancel`]: () => ({ order: order({ state: 'cancelled', refunded: 8235, can: ['forget'] }, { state: 'cancelled' }) }) }, { orders });
    await screen.findByRole('heading', { name: 'It’s yours.' });
    expect(document.querySelector('.fresh')).toBeNull();
    press('Cancel this order');
    expect(to(`${api}/cancel`)).toHaveLength(0);
    fireEvent.click(within(document.querySelector('dialog[open]') as HTMLElement).getByText('Cancel the order'));
    const title = await screen.findByRole('heading', { name: 'This order is cancelled.' });
    expect(to(`${api}/cancel`)[0]!.key).toBe('key1');
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole('button', { name: 'Forget my details' })).toBeTruthy();
  });

  it('confirms a waiting payment and presses the dot on', async () => {
    const waiting = order({ state: 'waiting', needsConfirm: true, can: ['confirm', 'cancel'] }, { state: 'waiting' });
    const { to } = open(at, { [api]: () => ({ order: waiting }), [`${api}/confirm`]: () => ({ order: order() }) }, { orders });
    await screen.findByRole('heading', { name: 'One more step.' });
    press('Confirm $82.35');
    await screen.findByRole('heading', { name: 'It’s yours.' });
    expect(to(`${api}/confirm`)[0]!.body).toEqual({ accept: true });
    expect(document.querySelector('.fresh .dot')).toBeTruthy();
  });

  it('shows the way so far and the tracking text', async () => {
    open(at, { [api]: () => ({ order: order({ can: [] }, { state: 'sent', tracking: 'Parcel 44 at the depot' }) }) }, { orders });
    expect(await screen.findByText('Parcel 44 at the depot')).toBeTruthy();
    expect(document.querySelector('[aria-current="step"]')?.textContent).toBe('On its way');
  });

  it('opens on another device with the number and email', async () => {
    const find = vi.fn(() => ({ id: ID, access: 'key1' }));
    const { to } = open(at, { '/api/orders/find': find, [api]: () => ({ order: order() }) });
    await screen.findByRole('heading', { name: 'Find your order.' });
    expect(to(api)).toHaveLength(0);
    type('Email', 'ana@example.com');
    press('Find it');
    await screen.findByRole('heading', { name: 'It’s yours.' });
    expect(to(api)[0]!.key).toBe('key1');
  });
});

it('says so when there is no such page', async () => {
  open('/nowhere', {});
  expect(await screen.findByRole('heading', { name: 'This page isn’t on the wall.' })).toBeTruthy();
});

it('ends every page with the credit, and says on About that the name is invented', async () => {
  open('/about', {});
  expect(within(screen.getByRole('contentinfo')).getByText(settings.credit!)).toBeTruthy();
  expect(screen.getByText(/copyright line below is one of those invented artists/)).toBeTruthy();
});
