import { describe, expect, it } from 'vitest';
import type { Part, Work } from '../src/shared/types.ts';
import { hang } from '../src/shop/hang.ts';
import { priceFrom, readAsk, stockWords, without, writeAsk } from '../src/shop/search.ts';

const part = (from: string, type: Part['type'] = 'feeling'): Part => ({ type, value: from, label: from, from });
const work = (width: number, height: number, id = `${width}x${height}`) => ({ id, width, height, choices: [] as Work['choices'] }) as Work;

describe('taking a phrase out of the words', () => {
  const cases: [q: string, from: string, left: string][] = [
    ['calm blue under $200', 'under $200', 'calm blue'],
    ['calm blue under $200', 'calm', 'blue under $200'],
    ['Calm and blue', 'calm', 'blue'],
    ['blue and calm', 'calm', 'blue'],
    ['calm, blue, large', 'blue', 'calm, large'],
    ['something calm for the bedroom', 'calm', 'bedroom'],
    ['calmer than calm', 'calm', 'calmer than'],
    ['rainy   sunday', 'rainy sunday', ''],
    ['café and été', 'été', 'café'],
    ['calm', 'calm', ''],
  ];
  it.each(cases)('%s without %s', (q, from, left) => expect(without(q, part(from), [part(from)])).toBe(left));

  it('takes the words out one by one when they are not next to each other', () => {
    expect(without('no bright red', part('no red', 'not'), [])).toBe('bright');
  });
  it('keeps the other phrases when the phrase is not in the words at all', () => {
    const gone = part('serene');
    expect(without('seren blue', gone, [gone, part('blue', 'color')])).toBe('blue');
  });
});

describe('the address', () => {
  it('goes there and back', () => {
    const ask = { q: 'calm & blue', size: 'small', max: '20000', available: true, sort: 'new', page: 3 } as const;
    expect(readAsk(new URLSearchParams(writeAsk(ask)))).toEqual(ask);
    expect(writeAsk({ q: '', size: '', max: '', available: false, sort: 'best', page: 1 })).toBe('');
  });
  it('reads nonsense as nothing picked', () => {
    expect(readAsk(new URLSearchParams('size=huge&max=-4&sort=random&page=0.5&available=yes'))).toEqual({ q: '', size: '', max: '', available: false, sort: 'best', page: 1 });
  });
});

describe('the wall', () => {
  it('keeps true relative size within a row, and fills every row', () => {
    const works = [work(600, 400, 'a'), work(300, 400, 'b'), work(210, 297, 'c'), work(1200, 900, 'd'), work(148, 105, 'e'), work(500, 700, 'f'), work(400, 400, 'g')], placed = hang(works);
    expect(placed.map(p => p.work.id)).toEqual(works.map(w => w.id));
    let row: typeof placed = [], used = 0;
    for (const p of placed) {
      row.push(p); used += p.span;
      if (used < 12) continue;
      expect(used).toBe(12);
      const scales = row.map(r => (r.width * r.span) / r.work.width);
      // Widths are whole percents, so allow for that rounding and nothing more.
      row.forEach((r, i) => expect(Math.abs(scales[i]! - scales[0]!)).toBeLessThanOrEqual((r.span + row[0]!.span) / r.work.width));
      row = []; used = 0;
    }
    expect(row).toEqual([]);
  });
  it('never hangs a postcard beside something that makes it a dot', () => {
    expect(hang([work(2000, 1500), work(100, 100)])[0]!.span).toBe(12);
  });
});

it('says the price that can still be paid', () => {
  const choice = { sku: 's', label: 'Print', width: 1, height: 1, edition: 25, price: 4500, stock: 2 };
  expect(priceFrom({ ...work(1, 1), choices: [{ ...choice, stock: 0, price: 1000 }, choice] })).toEqual({ price: 4500, more: false });
  expect(stockWords(choice)).toBe('2 of 25 left');
  expect(stockWords({ ...choice, edition: null, stock: 1 })).toBe('Only one');
});
