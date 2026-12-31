// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { Demo } from '../src/demo/demo.tsx';
import { openTab } from '../src/demo/tab.ts';
import { browserLike, press, type } from './studio-kit.tsx';

browserLike();
beforeEach(() => sessionStorage.clear());
const open = (at: string) => { history.replaceState({ idx: 0 }, '', `/some/folder/${at}`); return render(<Demo tab={openTab()} />); };
const wait = { timeout: 5000 }, line = () => within(screen.getByRole('complementary', { name: 'About this demo' }));

describe('the demo page', () => {
  it('buys a work, and the artist and the owner see the order', async () => {
    open('#/works/red-tide-line');
    expect(line().getByText('A demo. Nothing leaves your browser.')).toBeTruthy();
    await screen.findByRole('heading', { level: 1, name: 'Red tide line' }, wait);
    expect(document.querySelector('.show img')?.getAttribute('src')).toBe('./art/red-tide-line.svg');
    press('Add to basket');
    fireEvent.click(await screen.findByRole('link', { name: /^Go to basket/ }));
    fireEvent.click(await screen.findByRole('link', { name: /check out/i }));
    type('Name', 'Robin Example'); type('Email', 'robin@example.com');
    fireEvent.click(screen.getByRole('radio', { name: /Collect from the artist/ }));
    const buy = await screen.findByRole('button', { name: 'Place the order for $604.80' }, wait);
    fireEvent.click(buy);
    await screen.findByRole('heading', { name: 'It’s yours.' }, wait);
    expect(screen.getByText('Ready to collect')).toBeTruthy();
    expect(screen.queryByText('On its way')).toBeNull();
    expect(location.hash).toMatch(/^#\/orders\//);

    fireEvent.click(line().getByRole('link', { name: "Artist's studio" }));
    await screen.findByText('Signed in as Teodora Vasik', undefined, wait);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Orders' }));
    fireEvent.click((await screen.findAllByRole('link', { name: 'Red tide line' }))[0]!);
    expect(await screen.findByRole('heading', { name: 'Pack this for Robin Example.' })).toBeTruthy();

    fireEvent.click(line().getByRole('link', { name: "Owner's office" }));
    await screen.findByText('Signed in as Marit Fenwright', undefined, wait);
    expect(line().getByRole('link', { name: "Owner's office" }).getAttribute('aria-current')).toBe('true');
    fireEvent.click(screen.getByRole('link', { name: 'Orders' }));
    expect(await screen.findByText('Robin Example')).toBeTruthy();
  }, 20_000);

  it('changes the person, and starts over', async () => {
    open('#/studio');
    await screen.findByText('Signed in as Teodora Vasik', undefined, wait);
    press('Change person');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in as Seun Brandvold' }));
    await screen.findByText('Signed in as Seun Brandvold', undefined, wait);
    // A reload keeps everything.
    cleanup(); open('#/studio');
    await screen.findByText('Signed in as Seun Brandvold', undefined, wait);
    press('Start the demo over'); press('Start over');
    await screen.findByText('Signed in as Teodora Vasik', undefined, wait);
  }, 20_000);

  it.each([['#/nowhere', 'This page isn’t on the wall.'], ['#/studio/nowhere', "This page isn't here."], ['#/office/orders/none', null], ['', 'What should the room feel like?']])('opens something sensible at "%s"', async (at, title) => {
    open(at);
    if (title) expect(await screen.findByRole('heading', { level: 1, name: title }, wait)).toBeTruthy(); else expect(await screen.findByText('That order was not found.', undefined, wait)).toBeTruthy();
  }, 20_000);

  it('works where storage is blocked, and drops what an older demo kept', async () => {
    sessionStorage.setItem('artist-shops-demo.0.state', 'old');
    const tab = openTab();
    expect(sessionStorage.length).toBe(0);
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new Error('full'); };
    try { tab.set('a', '1'); expect(tab.get('a')).toBe('1'); } finally { Storage.prototype.setItem = set; }
  });

  it('allows files from its own folder only', () => {
    const html = readFileSync('sites/demo/index.html', 'utf8');
    expect(html).toContain("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'");
    expect(html).not.toMatch(/https?:\/\//);
  });
});
