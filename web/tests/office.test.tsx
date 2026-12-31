// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { OfficeRoutes } from '../src/office/index.tsx';
import type { OfficeArtist } from '../src/shared/types.ts';
import { browserLike, fakeApi, open, order, owner, parcel, press, type } from './studio-kit.tsx';

browserLike();
const start = (at: string, answers: Record<string, unknown>) => { const api = fakeApi({ 'GET /api/office/me': owner, ...answers }); open(at, api.api, <OfficeRoutes />); return api; };
const ORDER = '/api/office/orders/7KQ2M-X9D4T', mira: OfficeArtist = { id: 'mira-vale', name: 'Mira Vale', place: 'Alder', line: '', story: '', active: true, version: 2, people: ['mira@example.com'], live: 4 };

test('the first page shows sales, fees and what is late', async () => {
  start('/', { 'GET /api/office/sales': { today: 5000, sold30: 90000, fees30: 9000, orders30: 1, toSend: 1, late: [parcel('new')], days: [{ day: '2026-03-04', orders: 1, total: 90000 }] } });
  expect(await screen.findByText('1 parcel is late.')).toBeTruthy();
  expect(screen.getByText('The gallery sold $900 in 1 order in the last 30 days. The best day was March 4, with $900.')).toBeTruthy();
  expect(screen.getByText('$90 for the gallery in 30 days')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Low tide' }).getAttribute('href')).toBe('/orders/7KQ2M-X9D4T');
});

test('search stays out of the address and is still there after Back', async () => {
  const api = start('/orders', { 'GET /api/office/orders': { items: [], next: null }, 'GET /api/office/orders?q=nadia%20rowe': { items: [order([parcel('new')])], next: null }, [`GET ${ORDER}`]: { order: order([parcel('new')]) } });
  fireEvent.change(await screen.findByLabelText('Find an order'), { target: { value: 'nadia rowe' } });
  press('Find');
  fireEvent.click(await screen.findByRole('link', { name: '7KQ2M-X9D4T' }));
  await screen.findByRole('heading', { name: 'Order 7KQ2M-X9D4T.' });
  history.back();
  await waitFor(() => expect((screen.getByLabelText('Find an order') as HTMLInputElement).value).toBe('nadia rowe'));
  expect(document.location.search).toBe('');
  expect(await screen.findByRole('link', { name: '7KQ2M-X9D4T' })).toBeTruthy();
  expect(api.sent('GET', '/api/office/orders?q=nadia%20rowe').length).toBeGreaterThan(0);
});

test('a refund is for one parcel and loads the order again', async () => {
  const path = '/api/office/parcels/7KQ2M-X9D4T-1/refund', api = start('/orders/7KQ2M-X9D4T', { [`GET ${ORDER}`]: { order: order([parcel('sent')]) }, [`POST ${path}`]: { parcel: parcel('sent') } });
  fireEvent.click(await screen.findByRole('button', { name: 'Refund part of this parcel' }));
  type('Amount to refund', '200'); press('Refund');
  expect(await screen.findByText('The most you can refund is $138.60.')).toBeTruthy();
  type('Amount to refund', '12.50'); press('Refund $12.50');
  expect(await screen.findByText('Refunded $12.50.')).toBeTruthy();
  expect(api.sent('POST', path)).toEqual([{ amount: 1250, version: 3 }]);
  await waitFor(() => expect(api.sent('GET', ORDER)).toHaveLength(2));
});

test('an artist can be hidden, and the answer may leave out who signs in', async () => {
  const { people: _, live: __, ...plain } = mira, api = start('/artists/mira-vale', { 'GET /api/office/artists': { artists: [mira] }, 'PUT /api/office/artists/mira-vale': { artist: { ...plain, active: false, version: 3 } } });
  fireEvent.click(await screen.findByLabelText('Hidden'));
  type('Who may sign in', 'mira@example.com\nhelp@example.com');
  press('Save changes');
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(api.sent('PUT', '/api/office/artists/mira-vale')).toEqual([{ name: 'Mira Vale', place: 'Alder', people: ['mira@example.com', 'help@example.com'], active: false, version: 2 }]);
  expect((screen.getByLabelText('Who may sign in') as HTMLTextAreaElement).value).toBe('mira@example.com\nhelp@example.com');
  expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true);
});
