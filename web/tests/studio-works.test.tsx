// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { Draft, Work } from '../src/shared/types.ts';
import { StudioRoutes } from '../src/studio/index.tsx';
import { fit } from '../src/studio/picture.ts';
import { artist, browserLike, fakeApi, open, press, problem, type, work } from './studio-kit.tsx';

vi.mock('../src/studio/picture.ts', async real => ({ ...(await real<object>()), preparePhoto: async () => ({ data: 'SlBFRw==', url: 'blob:photo', width: 1600, height: 1200 }) }));
browserLike();
const NEW = '/api/studio/works', ONE = '/api/studio/works/low-tide';
const start = (at: string, answers: Record<string, unknown>) => { const api = fakeApi({ 'GET /api/studio/me': artist, ...answers }); open(at, api.api, <StudioRoutes />); return api; };
const draft: Draft = {
  work: { title: 'Low tide', kind: 'painting', width: 406, height: 305, feelings: ['calm'], choices: [{ sku: '', label: 'Original', width: 406, height: 305, price: 12000, stock: 1, edition: null }] },
  from: { title: 'called Low tide', size: '16 by 12 inches', price: 'for $120', feelings: 'very calm' }, missing: [{ field: 'medium', question: 'What did you make it with?' }, { field: 'image', question: 'Can you add a picture?' }],
};

describe('a new work', () => {
  test('is filled in from the artist\'s words, and saved only on Save draft', async () => {
    const api = start('/works/new', { 'POST /api/studio/draft': draft, [`POST ${NEW}`]: { work: work() }, [`GET ${ONE}`]: { work: work() }, 'POST /api/studio/pictures': { image: 'pictures/a.jpg', width: 1600, height: 1200 } });
    fireEvent.change(await screen.findByLabelText('Your words'), { target: { value: 'A very calm painting called Low tide, 16 by 12 inches, for $120.' } });
    press('Fill in the form');
    expect(((await screen.findByLabelText('Title')) as HTMLInputElement).value).toBe('Low tide');
    for (const words of ['called Low tide', '16 by 12 inches', 'for $120', 'very calm']) expect(screen.getByText(`From your words: “${words}”`)).toBeTruthy();
    expect((screen.getByLabelText('Price') as HTMLInputElement).value).toBe('120');
    expect((screen.getAllByLabelText(/^Width in inches/)[0] as HTMLInputElement).value).toBe('16');

    expect(screen.getByText('2 questions left.')).toBeTruthy();
    press('What did you make it with?');
    expect(document.activeElement).toBe(screen.getByLabelText('Made with'));
    type('Made with', 'Oil on linen');
    expect(screen.getByText('One question left.')).toBeTruthy();
    // The words no longer explain a title that the artist changed.
    type('Title', 'Lower tide');
    expect(screen.queryByText('From your words: “called Low tide”')).toBeNull();

    fireEvent.change(screen.getByLabelText('Choose a picture'), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Not saved yet.')).toBeTruthy();
    expect(api.calls.filter(c => c.method !== 'GET').map(c => c.path)).toEqual(['/api/studio/draft']);
    press('Save draft');
    await waitFor(() => expect(api.sent('POST', NEW)).toHaveLength(1));
    expect(api.sent('POST', '/api/studio/pictures')).toEqual([{ data: 'SlBFRw==' }]);
    expect(api.sent('POST', NEW)[0]).toMatchObject({ title: 'Lower tide', medium: 'Oil on linen', image: 'pictures/a.jpg', width: 406, height: 305, choices: [{ price: 12000, width: 406, height: 305 }] });
    await waitFor(() => expect(document.location.pathname).toBe('/works/low-tide'));
  });

  test('an unclear price is asked again, never guessed', async () => {
    const api = start('/works/new', { 'POST /api/studio/draft': draft });
    fireEvent.change(await screen.findByLabelText('Your words'), { target: { value: 'Low tide' } });
    press('Fill in the form');
    fireEvent.change(await screen.findByLabelText('Price'), { target: { value: '1,20' } });
    press('Save draft');
    expect(await screen.findByText('Write the price like 120 or 120.50.')).toBeTruthy();
    expect(screen.getByLabelText('Price').getAttribute('aria-invalid')).toBe('true');
    expect(api.sent('POST', NEW)).toEqual([]);
  });
});

describe('an existing work', () => {
  test('says why it can\'t go on sale, and jumps to what is missing', async () => {
    start('/works/low-tide', { [`GET ${ONE}`]: { work: work({ alt: '' }) }, [`POST ${ONE}/state`]: problem(422, 'check_fields', 'Some details need fixing.', { alt: "Describe the picture for people who can't see it." }) });
    fireEvent.click(await screen.findByRole('button', { name: 'Put on sale' }));
    const why = (await screen.findByText("It can't go on sale yet.")).closest<HTMLElement>('[role=alert]')!;
    within(why).getByRole('button').click();
    expect(document.activeElement).toBe(screen.getByLabelText('Describe the picture'));
  });

  test('changed somewhere else: nothing typed is lost, and it can be saved over', async () => {
    let latest = work();
    const api = start('/works/low-tide', { [`GET ${ONE}`]: () => ({ work: latest }), [`PUT ${ONE}`]: (b: unknown) => (b as Work).version === 5 ? { work: work({ title: 'Mine', version: 6 }) } : problem(409, 'changed', 'Changed')() });
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Mine' } });
    latest = work({ title: 'Theirs', version: 5 });
    press('Save draft');
    expect(await screen.findByText('This was changed somewhere else while you had it open.')).toBeTruthy();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Mine');
    press('Save mine');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(api.sent('PUT', ONE).map(b => (b as Work).version)).toEqual([2, 5]);
  });

  test('a choice someone bought comes back when the service refuses to remove it', async () => {
    const two = work({ choices: [...work().choices, { sku: 'low-tide-print', label: 'Print', width: 200, height: 150, price: 3000, stock: 4, edition: 20 }] });
    start('/works/low-tide', { [`GET ${ONE}`]: { work: two }, [`PUT ${ONE}`]: problem(409, 'ordered', '“Print” has been ordered, so it can\'t be removed.') });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Print' }));
    press('Save draft');
    expect(await screen.findByText(/has been ordered/)).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Print' })).toBeTruthy();
  });

  test('asks before unsaved changes are lost, by link and by Back', async () => {
    start('/works', { [`GET ${NEW}`]: { works: [work()] }, [`GET ${ONE}`]: { work: work() } });
    fireEvent.click(await screen.findByRole('link', { name: 'Low tide' }));
    const title = () => screen.getByLabelText('Title') as HTMLInputElement;
    await screen.findByLabelText('Title');
    type('Title', 'Half done');
    fireEvent.click(screen.getByRole('link', { name: 'Orders' }));
    expect(await screen.findByText('Leave without saving?')).toBeTruthy();
    press('Stay here');
    expect(title().value).toBe('Half done');

    act(() => history.back());
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Leave without saving?' })).toBeTruthy());
    await waitFor(() => expect(document.location.pathname).toBe('/works/low-tide'));
    expect(title().value).toBe('Half done');
    press('Leave without saving');
    expect(await screen.findByRole('heading', { name: 'Works.' })).toBeTruthy();
    expect(document.location.pathname).toBe('/works');
  });
});

test('stock is sent as a change, and quick presses are gathered', async () => {
  let stock = 3;
  const w = () => work({ state: 'live', choices: [{ ...work().choices[0]!, stock }] });
  const api = start('/works', { [`GET ${NEW}`]: () => ({ works: [w()] }), 'POST /api/studio/stock': async (b: unknown) => { await new Promise(r => setTimeout(r, 5)); stock += (b as { change: number }).change; return { work: w() }; } });
  const count = await screen.findByRole('group', { name: 'In stock: Low tide, Original' }), more = within(count).getByRole('button', { name: 'One more' }), shown = () => count.querySelector('output')!.textContent;
  fireEvent.click(more); fireEvent.click(more); fireEvent.click(more);
  expect(shown()).toBe('6');
  await waitFor(() => expect(api.sent('POST', '/api/studio/stock')).toEqual([{ sku: 'low-tide-original', change: 1 }, { sku: 'low-tide-original', change: 2 }]));
  await waitFor(() => expect(stock).toBe(6));
  expect(shown()).toBe('6');
});

test('stock that ran out meanwhile goes back to the truth', async () => {
  let stock = 1;
  start('/works', { [`GET ${NEW}`]: () => ({ works: [work({ state: 'live', choices: [{ ...work().choices[0]!, stock }] })] }), 'POST /api/studio/stock': () => { stock = 0; return problem(409, 'too_few', 'There are only 0 left.')(); } });
  fireEvent.click(await screen.findByRole('button', { name: 'One fewer' }));
  expect(await screen.findByText('There are only 0 left.')).toBeTruthy();
  expect(await screen.findByText('Sold out')).toBeTruthy();
});

test('pictures shrink to fit and never grow', () => {
  expect(fit(4000, 3000)).toEqual({ width: 1600, height: 1200 });
  expect(fit(800, 600)).toEqual({ width: 800, height: 600 });
  expect(fit(20, 9000)).toEqual({ width: 4, height: 1600 });
});
