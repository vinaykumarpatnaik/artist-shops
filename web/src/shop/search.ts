import type { Choice, Found, Part, Sort, Work } from '../shared/types.ts';

/** Everything a search is made of lives in the address, under the same names the API uses. */
export interface Ask { q: string; size: string; max: string; available: boolean; sort: Sort; page: number }
export const SORTS: [Sort, string][] = [['best', 'Best match'], ['new', 'Newest'], ['price-up', 'Lowest price'], ['price-down', 'Highest price']];
export const MOST_WORDS = 200;

export function readAsk(address: URLSearchParams): Ask {
  const size = address.get('size') ?? '', max = address.get('max') ?? '', page = Number(address.get('page')), sort = SORTS.find(([s]) => s === address.get('sort'));
  return {
    q: tidy(address.get('q') ?? '').slice(0, MOST_WORDS), size: ['small', 'medium', 'large'].includes(size) ? size : '', max: /^[1-9]\d{0,8}$/.test(max) ? max : '',
    available: address.get('available') === '1', sort: sort?.[0] ?? 'best', page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}
/** Only what differs from the usual goes in, so a plain search keeps a short address. */
export function writeAsk(ask: Partial<Ask>): string {
  const p = new URLSearchParams();
  if (ask.q) p.set('q', ask.q);
  if (ask.size) p.set('size', ask.size);
  if (ask.max) p.set('max', ask.max);
  if (ask.available) p.set('available', '1');
  if (ask.sort && ask.sort !== 'best') p.set('sort', ask.sort);
  if (ask.page && ask.page > 1) p.set('page', String(ask.page));
  const text = p.toString();
  return text ? `?${text}` : '';
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Little words that mean nothing once the word they led to is gone. */
const JOINERS = 'and|or|but|with|for|in|of|to|the|a|an|that|is|feels?|like|something';
/** \b treats "é" as an edge, so words are bounded by "not a letter or digit" instead. */
const cut = (text: string, phrase: string) => text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(tidy(phrase)).replace(/ /g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu'), ' ');

/** The buyer's words without one phrase, reading as if it had never been typed. */
export function without(q: string, part: Part, understood: Part[]): string {
  let left = cut(q, part.from);
  if (left === q) for (const word of part.from.split(/\s+/)) left = cut(left, word);
  // The search read a phrase that is not in the words as typed. Keep the other phrases instead.
  if (left === q) left = understood.filter(p => p.from !== part.from).map(p => p.from).join(' ');
  left = tidy(left.replace(/([,;])[\s,;]+/g, '$1 ').replace(/\s+([,;.!?])/g, '$1'));
  const ends = new RegExp(`^(?:[\\s,;.]|(?:${JOINERS})(?=[\\s,;.]|$))+|(?:[\\s,;]|(?<=[\\s,;]|^)(?:${JOINERS}))+$`, 'giu');
  return tidy(left.replace(ends, ''));
}

export const isSold = (work: Work) => work.choices.every(c => c.stock < 1);
/** The lowest price a buyer can still pay, or the lowest there was when everything is sold. */
export function priceFrom(work: Work): { price: number; more: boolean } | null {
  const open = work.choices.filter(c => c.stock > 0), prices = (open.length ? open : work.choices).map(c => c.price);
  return prices.length ? { price: Math.min(...prices), more: new Set(prices).size > 1 } : null;
}
export function stockWords(c: Choice): string {
  if (c.edition !== null) return c.stock === 1 ? `The last of ${c.edition}` : `${c.stock} of ${c.edition} left`;
  return c.stock === 1 ? 'Only one' : c.stock <= 5 ? `${c.stock} left` : 'Ready to send';
}
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const foundTitle = (found: Found, asked: boolean) => !found.total ? 'Nothing fits all of that.' : asked ? `${counted(found.total, 'work')}.` : 'Everything on the wall.';
