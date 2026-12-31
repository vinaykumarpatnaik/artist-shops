import { cleanup, fireEvent, render, screen, type RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BrowserRouter } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import { ApiError, type Api } from '../src/shared/api.ts';
import { SideProvider } from '../src/shared/side.tsx';
import type { Me, Order, Parcel, ParcelState, Settings, Step, StudioParcel, Work } from '../src/shared/types.ts';

export const settings: Settings = {
  name: 'Quiet Wall', demo: true, currency: 'USD', locale: 'en-US', timeZone: 'America/New_York', countries: ['US'], taxName: 'Sales tax', taxRate: 800, maxLines: 20, maxEach: 9, credit: null,
  delivery: [{ id: 'post', name: 'Post', note: '', price: 900, freeFrom: null, address: true }],
};
export const artist: Me = { email: 'mira@example.com', name: 'Mira Vale', role: 'artist', artistId: 'mira-vale' };
export const owner: Me = { email: 'ines@example.com', name: 'Ines Holt', role: 'owner', artistId: null };

const CAN: Record<ParcelState, Step[]> = { waiting: ['cancel'], new: ['cancel', 'pack'], packed: ['cancel', 'send'], sent: ['deliver', 'return'], delivered: ['return'], cancelled: [], returned: [] };
export function parcel(state: ParcelState, more: Partial<StudioParcel> = {}): StudioParcel {
  return {
    id: '7KQ2M-X9D4T-1', orderId: '7KQ2M-X9D4T', artistId: 'mira-vale', artistName: 'Mira Vale', state, version: 3, placedAt: Date.UTC(2026, 2, 4, 15),
    lines: [{ sku: 'low-tide-original', workId: 'low-tide', title: 'Low tide', label: 'Original', image: 'art/low-tide.svg', price: 12000, qty: 1, total: 12000 }],
    goods: 12000, delivery: 900, tax: 960, total: 13860, refunded: 0, tracking: '', events: [{ at: Date.UTC(2026, 2, 4, 15), what: 'Paid', note: '' }], can: CAN[state], fee: 1200, earns: 11700,
    customer: { name: 'Nadia Rowe', note: 'Ring twice.', address: { street: '4 Mill Lane', more: '', city: 'Alder', region: 'VT', postcode: '05001', country: 'US' } }, deliveryName: 'Post', forgotten: false, ...more,
  };
}
export function order(parcels: Parcel[]): Order {
  return {
    id: '7KQ2M-X9D4T', state: 'paid', placedAt: Date.UTC(2026, 2, 4, 15), customer: { name: 'Nadia Rowe', email: 'nadia@example.com', note: '', address: null }, forgotten: false, deliveryId: 'post', deliveryName: 'Post',
    goods: 12000, delivery: 900, tax: 960, total: 13860, refunded: 0, currency: 'USD', needsConfirm: false, parcels, can: [],
  };
}
export const work = (more: Partial<Work> = {}): Work => ({
  id: 'low-tide', artistId: 'mira-vale', artistName: 'Mira Vale', title: 'Low tide', kind: 'painting', medium: 'Oil on linen', year: 2025, words: 'The beach at six in the morning.', image: 'art/low-tide.svg', alt: 'A gray beach', width: 406, height: 305,
  feelings: ['calm'], colors: ['gray'], subjects: ['sea'], state: 'draft', publishedAt: null, version: 2, choices: [{ sku: 'low-tide-original', label: 'Original', width: 406, height: 305, price: 12000, stock: 1, edition: null }], ...more,
});

export type Call = { method: string; path: string; body: unknown };
type Answer = unknown | ((body: unknown) => unknown);
/** Answers from a list of "METHOD /path". A function may throw an ApiError. Anything not listed fails the test's own way: a 404. */
export function fakeApi(answers: Record<string, Answer>) {
  const calls: Call[] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    calls.push({ method, path, body });
    const answer = answers[`${method} ${path}`];
    if (answer === undefined) throw new ApiError(404, { code: 'not_found', message: `No answer for ${method} ${path}` });
    return typeof answer === 'function' ? (answer as (b: unknown) => unknown)(body) : answer;
  };
  const api = { get: (p: string) => call('GET', p), post: (p: string, b?: unknown) => call('POST', p, b), put: (p: string, b?: unknown) => call('PUT', p, b) } as Api;
  return { api, calls, sent: (method: string, path: string) => calls.filter(c => c.method === method && c.path === path).map(c => c.body) };
}
export const problem = (status: number, code: string, message: string, fields?: Record<string, string>) => () => { throw new ApiError(status, { code, message, fields }); };

export function open(at: string, api: Api, routes: ReactNode, more: Partial<Settings> = {}): RenderResult {
  history.replaceState({ idx: 0 }, '', at);
  const kept = new Map<string, unknown>();
  const side = { api, prefix: '', picture: (i: string) => `/${i}`, keep: { get: <T,>(n: string) => (kept.get(n) ?? null) as T | null, set: (n: string, v: unknown) => void kept.set(n, v) }, settings: { ...settings, ...more } };
  return render(<BrowserRouter><SideProvider side={side}>{routes}</SideProvider></BrowserRouter>);
}
export const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
export const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Call at the top of a test file. jsdom lacks a few things that every browser has. */
export function browserLike() {
  beforeEach(() => {
    vi.stubGlobal('scrollTo', () => {});
    const d = HTMLDialogElement.prototype;
    if (!d.showModal) {
      d.showModal = function () { this.setAttribute('open', ''); };
      d.close = function () { if (this.hasAttribute('open')) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); } };
    }
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
}
