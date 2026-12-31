import { describe, expect, it } from 'vitest';
import listings from '../../contract/listing-cases.json' with { type: 'json' };
import cases from '../../contract/search-cases.json' with { type: 'json' };
import { draftListing } from '../src/demo/search/listing.ts';
import type { Query } from '../src/demo/search/search.ts';
import { ArtSearch } from '../src/demo/search/search.ts';
import type { Work } from '../src/shared/types.ts';

// The Java search is tested with the same files, so both must give these exact answers.
const search = new ArtSearch(cases.items as unknown as Work[]);
const empty: Query = { text: '', feelings: [], size: null, max: null, kind: null, color: null, artistId: null, available: false, sort: null, page: 1 };
const find = (query: Partial<Query>) => search.find({ ...empty, ...query });

describe('the search in the demo', () => {
  it.each(cases.cases.map(c => [JSON.stringify(c.query), c] as const))('gives the exact answer to %s', (_, { query, ...expected }) => {
    // As text, so the order of everything counts too.
    const { total, page, pages, results, understood, ignored } = find(query);
    expect(JSON.stringify({ understood, ignored, total, page, pages, results })).toBe(JSON.stringify({ understood: expected.understood, ignored: expected.ignored, total: expected.total, page: expected.page, pages: expected.pages, results: expected.results }));
  });

  it.each(cases.evaluation)('understands the $name set of plain searches', ({ queries }) => {
    const missed = queries.filter(q => {
      const { understood, ignored } = find({ text: q.text }), got = new Set(understood.map(p => `${p.type}:${p.value}`));
      return JSON.stringify([[...got].sort(), ignored]) !== JSON.stringify([[...new Set(q.understood)].sort(), q.ignored]);
    });
    expect(missed.length).toBeLessThanOrEqual(Math.floor(queries.length / 20));
  });

  it('finds works that feel alike, at most two by one artist first', () => {
    const id = cases.items[0]!.id, artist = new Map(cases.items.map(w => [w.id, w.artistId])), alike = search.alike(id, 4), by = alike.map(x => artist.get(x));
    expect(alike).toHaveLength(4);
    expect(alike).not.toContain(id);
    expect(by.every(a => by.filter(b => b === a).length <= 2)).toBe(true);
    expect(search.alike('nothing', 4)).toEqual([]);
  });

  it('stays quick with hostile text', () => {
    for (const part of ['a', "a'", '1,111', '$1 ', '11x14 ', 'no red, ', '\uD83C', 'e\u0301', '"', 'zz zq ']) {
      const text = part.repeat(200_000 / part.length), start = performance.now();
      find({ text });
      draftListing(text);
      expect(performance.now() - start).toBeLessThan(2000);
    }
  });
});

describe('listing help in the demo', () => {
  it.each(listings.cases.map(c => [c.words, c.draft] as const))('drafts %j', (words, draft) => { expect(JSON.stringify(draftListing(words))).toBe(JSON.stringify(draft)); });
});
