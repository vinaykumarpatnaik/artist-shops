// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { OfficeRoutes } from '../src/office/index.tsx';
import { ApiError } from '../src/shared/api.ts';
import { StudioRoutes } from '../src/studio/index.tsx';
import { artist, browserLike, fakeApi, open, owner, press, problem, work } from './studio-kit.tsx';

browserLike();

test('an owner in the studio, and an artist in the office, are told where they are', async () => {
  const first = open('/', fakeApi({ 'GET /api/studio/me': owner }).api, <StudioRoutes />, { demo: false });
  expect((await screen.findByRole('alert')).textContent).toContain('You are signed in as Ines Holt, the gallery owner.');
  expect(screen.queryByRole('navigation')).toBeNull();
  first.unmount();
  open('/', fakeApi({ 'GET /api/office/me': artist }).api, <OfficeRoutes />, { demo: false });
  expect((await screen.findByRole('alert')).textContent).toContain('You are signed in as Mira Vale, an artist.Only the gallery owner can open the office.');
});

test('an address the gallery does not know', async () => {
  open('/', fakeApi({ 'GET /api/studio/me': problem(403, 'not_yours', 'No') }).api, <StudioRoutes />, { demo: false });
  expect(await screen.findByText("This account can't come in.")).toBeTruthy();
});

test('the demo lets you pick a person who works here', async () => {
  let me: unknown = null;
  const api = fakeApi({
    'GET /api/studio/me': () => me ?? problem(401, 'sign_in', 'Sign in')(), 'GET /api/demo/people': { people: [artist, owner] }, 'GET /api/studio/works': { works: [work()] },
    // A front door may answer with a cookie and no body.
    'POST /sign-in': () => { me = artist; throw new ApiError(204, null); },
  });
  open('/works', api.api, <StudioRoutes />);
  const button = await screen.findByRole('button', { name: 'Sign in as Mira Vale' });
  expect(screen.queryByText('Ines Holt')).toBeNull();
  button.click();
  expect(await screen.findByRole('link', { name: 'Low tide' })).toBeTruthy();
  expect(api.sent('POST', '/sign-in')).toEqual([{ email: 'mira@example.com' }]);
});

test('outside the demo nobody is listed', async () => {
  const api = fakeApi({ 'GET /api/office/me': problem(401, 'sign_in', 'Sign in') });
  open('/', api.api, <OfficeRoutes />, { demo: false });
  expect(await screen.findByText(/Sign in through the gallery's own sign-in/)).toBeTruthy();
  expect(api.sent('GET', '/api/demo/people')).toEqual([]);
});

test('a sign-in that runs out keeps the page', async () => {
  const api = fakeApi({ 'GET /api/studio/me': artist, 'GET /api/studio/page': { artist: { id: 'mira-vale', name: 'Mira Vale', place: 'Alder', line: '', story: 'Old', active: true, version: 1 } }, 'PUT /api/studio/page': problem(401, 'sign_in', 'Sign in to go on.') });
  open('/page', api.api, <StudioRoutes />, { demo: false });
  fireEvent.change(await screen.findByLabelText('Your story'), { target: { value: 'New words' } });
  press('Save my page');
  await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('Your sign-in ran out.'));
  expect((screen.getByLabelText('Your story') as HTMLTextAreaElement).value).toBe('New words');
});
