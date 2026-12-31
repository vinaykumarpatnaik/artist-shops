// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { ParcelState } from '../src/shared/types.ts';
import { StudioRoutes } from '../src/studio/index.tsx';
import { artist, browserLike, fakeApi, open, parcel, press, problem, type } from './studio-kit.tsx';

browserLike();
const PATH = '/api/studio/parcels/7KQ2M-X9D4T-1', AT = '/orders/7KQ2M-X9D4T-1';
const show = (first: ReturnType<typeof parcel>, more: Record<string, unknown> = {}) => {
  const api = fakeApi({ 'GET /api/studio/me': artist, [`GET ${PATH}`]: { parcel: first }, ...more });
  open(AT, api.api, <StudioRoutes />);
  return api;
};

describe('the next step', () => {
  test.each<[ParcelState, string | null, string]>([
    ['waiting', null, 'Waiting for Nadia Rowe to pay.'], ['new', 'Mark as packed', 'Pack this for Nadia Rowe.'], ['packed', 'Mark as sent', 'Ready to send to Nadia Rowe.'],
    ['sent', 'Mark as delivered', 'On its way to Nadia Rowe.'], ['delivered', null, 'Delivered to Nadia Rowe.'], ['cancelled', null, 'This order was cancelled.'], ['returned', null, 'This order came back.'],
  ])('%s', async (state, button, heading) => {
    show(parcel(state));
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(heading);
    const main = screen.queryAllByRole('button', { name: /^Mark as/ });
    expect(main.map(b => b.textContent)).toEqual(button ? [button] : []);
  });

  test('sends the tracking number with the version it saw', async () => {
    const api = show(parcel('packed'), { [`POST ${PATH}/step`]: { parcel: parcel('sent', { version: 4, tracking: 'AB 12' }) } });
    await screen.findByText('Ready to send to Nadia Rowe.');
    type(/Tracking number/, ' AB 12 ');
    press('Mark as sent');
    expect(await screen.findByText('On its way to Nadia Rowe.')).toBeTruthy();
    expect(api.sent('POST', `${PATH}/step`)).toEqual([{ step: 'send', version: 3, tracking: 'AB 12' }]);
  });

  test('a buyer who collects gets no tracking number', async () => {
    show(parcel('packed', { customer: { name: 'Nadia Rowe', note: '', address: null } }));
    expect(await screen.findByRole('button', { name: 'Mark as ready to collect' })).toBeTruthy();
    expect(screen.queryByLabelText(/Tracking/)).toBeNull();
  });
});

test('when someone else was first, it loads the latest and says so', async () => {
  let latest = parcel('new');
  const api = show(latest, { [`GET ${PATH}`]: () => ({ parcel: latest }), [`POST ${PATH}/step`]: () => { latest = parcel('packed', { version: 4 }); return problem(409, 'changed', 'Changed')(); } });
  await screen.findByText('Pack this for Nadia Rowe.');
  press('Mark as packed');
  expect(await screen.findByText('Ready to send to Nadia Rowe.')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('This order changed while you had it open.');
  expect(api.sent('GET', PATH)).toHaveLength(2);
});

test('cancel asks first and says what goes back', async () => {
  const api = show(parcel('new', { refunded: 860 }), { [`POST ${PATH}/step`]: { parcel: parcel('cancelled') } });
  await screen.findByText('Pack this for Nadia Rowe.');
  press('Cancel this order');
  const ask = await screen.findByRole('dialog');
  expect(ask.textContent).toContain('Nadia Rowe gets $130 back');
  expect(api.sent('POST', `${PATH}/step`)).toEqual([]);
  within(ask).getByRole('button', { name: 'Cancel and refund' }).click();
  expect(await screen.findByText('This order was cancelled.')).toBeTruthy();
  expect(api.sent('POST', `${PATH}/step`)).toEqual([{ step: 'cancel', version: 3 }]);
});

test('a return needs an answer about selling the piece again', async () => {
  const api = show(parcel('delivered'), { [`POST ${PATH}/step`]: { parcel: parcel('returned') } });
  await screen.findByText('Delivered to Nadia Rowe.');
  press('It came back');
  press('Take it back and refund');
  expect(await screen.findByText('Choose yes or no first.')).toBeTruthy();
  screen.getByLabelText('No, it is damaged or lost').click();
  press('Take it back and refund');
  await waitFor(() => expect(api.sent('POST', `${PATH}/step`)).toEqual([{ step: 'return', version: 3, restock: false }]));
});

describe('a partial refund', () => {
  test('never goes above what is left, and says what the artist will earn', async () => {
    const api = show(parcel('new', { refunded: 860 }), { [`POST ${PATH}/refund`]: { parcel: parcel('new', { refunded: 2860, version: 4 }) } });
    await screen.findByText('Pack this for Nadia Rowe.');
    press('Refund part of it');
    type('Amount to refund', '130.01'); press('Refund');
    expect(await screen.findByText('The most you can refund is $130.')).toBeTruthy();
    type('Amount to refund', 'twenty'); press('Refund');
    expect(await screen.findByText('Type an amount, such as 20 or 12.50.')).toBeTruthy();
    expect(api.sent('POST', `${PATH}/refund`)).toEqual([]);
    type('Amount to refund', '$20');
    expect(screen.getByRole('dialog').textContent).toContain('Nadia Rowe gets $20 back. You will earn $88.40 from this order.');
    press('Refund $20');
    expect(await screen.findByText('Refunded $20.')).toBeTruthy();
    expect(api.sent('POST', `${PATH}/refund`)).toEqual([{ amount: 2000, version: 3 }]);
  });
  test.each<ParcelState>(['waiting', 'cancelled', 'returned'])('is not offered when the order is %s', async state => {
    show(parcel(state));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: 'Refund part of it' })).toBeNull();
  });
});

test('the first page says what matters now', async () => {
  const api = fakeApi({
    'GET /api/studio/me': artist, 'GET /api/studio/parcels?state=new': { items: [parcel('new', { id: 'B-1', placedAt: Date.UTC(2026, 2, 6, 15) }), parcel('new')], next: null },
    'GET /api/studio/sales': { toSend: 2, earned30: 45000, orders30: 3, days: [{ day: '2026-03-04', orders: 1, total: 12000 }, { day: '2026-03-05', orders: 2, total: 33000 }] },
  });
  open('/', api.api, <StudioRoutes />);
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toMatch(/^Good (morning|afternoon|evening), Mira Vale\.$/);
  expect(await screen.findByText(/^Next: Low tide for Nadia Rowe in Alder\. Ordered March 4/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open this order' }).getAttribute('href')).toBe('/orders/7KQ2M-X9D4T-1');
  const words = 'You earned $450 from 3 orders in the last 30 days. Your best day was March 5, with $330.';
  expect(screen.getByRole('img', { name: words })).toBeTruthy();
  expect(screen.getByText(words)).toBeTruthy();
});
