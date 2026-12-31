import { describe, expect, test } from 'vitest';
import { fromForm, placeOf, toForm } from '../src/studio/form.ts';
import { greeting } from '../src/studio/staff/hooks.tsx';
import { readInches, readPrice, writeInches, writePrice } from '../src/studio/staff/read.ts';
import { readPeople } from '../src/office/artists.tsx';

const US = { currency: 'USD', locale: 'en-US' };

test.each<[string, number | null]>([['120', 12000], ['$120', 12000], [' $ 1,200.50 ', 120050], ['12.5', 1250], ['1,234,567', 123456700], ['1,20', null], ['12.505', null], ['12,50', null], ['about 20', null], ['-5', null], ['', null], ['€20', null]])('the price %j', (text, cents) => {
  expect(readPrice(text, 'USD', 'en-US')).toBe(cents);
});
test('prices read back as they were written', () => { for (const n of [1, 99, 100, 1250, 120000]) expect(readPrice(writePrice(n, 'USD'), 'USD', 'en-US')).toBe(n); });

test.each<[string, number | null]>([['12', 305], ['12.5', 318], ['12½', 318], ['12 1/2', 318], ['1/2', 13], ['16"', 406], ['8 in', 203], ['0', null], ['big', null], ['', null], ['1/0', null]])('the size %j', (text, mm) => { expect(readInches(text)).toBe(mm); });
test('saving a size without touching it changes nothing', () => { for (let mm = 1; mm <= 3000; mm++) expect(readInches(writeInches(mm))).toBe(mm); });

describe('the form of a work', () => {
  const original = { sku: 'a-original', label: 'Original', width: 406, height: 305, price: 12000, stock: 1, edition: null };
  test('a choice as big as the piece follows its size', () => {
    const form = toForm({ title: 'A', kind: 'print', width: 406, height: 305, choices: [original, { ...original, sku: 'a-print', width: 200, height: 150 }] }, US);
    expect(form.choices.map(c => c.wide)).toEqual(['', writeInches(200)]);
    const { fields, problems } = fromForm({ ...form, wide: '20', tall: '10' }, US);
    expect(problems).toEqual({});
    expect(fields.choices.map(c => [c.width, c.height])).toEqual([[508, 254], [200, 150]]);
  });
  test('empty rows are left out, and problems still find the right row', () => {
    const form = toForm({ title: 'A', kind: 'print', width: 406, height: 305 }, US);
    const { fields, rows, problems } = fromForm({ ...form, choices: [form.choices[0]!, { ...form.choices[0]!, key: 'b', label: 'Print', price: '30' }] }, US);
    expect(problems).toEqual({});
    expect(fields.choices).toHaveLength(1);
    expect(placeOf('choices.0.price', rows)).toBe('choices.1.price');
    expect(placeOf('choices[0].width', rows)).toBe('choices.1.size');
    expect([placeOf('width'), placeOf('price'), placeOf('title')]).toEqual(['size', 'choices.0.price', 'title']);
  });
});

test('greets by the clock', () => { expect([3, 5, 11, 12, 17, 18, 23].map(greeting)).toEqual(['Good evening', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']); });
test('people pasted in any shape', () => { expect(readPeople('Mira@Example.com, a@b.co\n\n a@b.co')).toEqual(['mira@example.com', 'a@b.co']); });
