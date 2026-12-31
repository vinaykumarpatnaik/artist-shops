import type { Choice, Part, Work } from '../../shared/types.ts';
import * as LEX from './lexicon.ts';
import type { Not, Price, Reach, Soft, Wish } from './reader.ts';
import { readWish } from './reader.ts';
import { Shelf, Shop } from './shop.ts';
import { capital, list, small } from './words.ts';

/** What the buyer typed, plus anything they pressed. Pressed filters are exact; typed words are understood. */
export interface Query {
  text: string | null; feelings: string[] | null; size: string | null; max: number | null; kind: string | null; color: string | null; artistId: string | null;
  available: boolean; sort: string | null; page: number;
}
export interface Answer { total: number; page: number; pages: number; results: { id: string; why: string }[]; understood: Part[]; ignored: string[] }

export const PAGE_SIZE = 24;
/** Two millimeters either way, because artists round their sizes. */
const SLACK = 2;

interface Pressed { feelings: Set<string>; size: string | null; kind: string | null; color: string | null; artist: string | null; max: Price | null; available: boolean }
/** How a work met one thing the buyer asked for: by its tags, its title, what it is made with, or the artist's words. */
interface Meets { how: 'tag' | 'title' | 'medium' | 'wrote'; strength: number; key: string }
/** `price` is the lowest price among the choices that fit. */
interface Match { shelf: Shelf; met: number; strength: number; inStock: boolean; price: number }

type Order = (a: Match, b: Match) => number;
const newest: Order = (a, b) => (b.shelf.work.publishedAt ?? 0) - (a.shelf.work.publishedAt ?? 0) || (a.shelf.work.id < b.shelf.work.id ? -1 : a.shelf.work.id > b.shelf.work.id ? 1 : 0);
const soldLast: Order = (a, b) => Number(b.inStock) - Number(a.inStock);
const best: Order = (a, b) => b.met - a.met || b.strength - a.strength || soldLast(a, b) || newest(a, b);
const ORDERS = new Map<string | null, Order>([['new', newest], ['price-up', (a, b) => soldLast(a, b) || a.price - b.price || best(a, b)], ['price-down', (a, b) => soldLast(a, b) || b.price - a.price || best(a, b)]]);

/** Search by feeling over the live works, the same as services/search does it. */
export class ArtSearch {
  private readonly shop: Shop;

  constructor(works: Work[]) { this.shop = new Shop(works); }

  find(query: Query): Answer {
    const pressed = this.pressed(query), wish = readWish(this.shop, query.text ?? '', pressed.feelings.size > 0);
    const found = this.shop.shelves.flatMap(s => match(s, wish, pressed) ?? []).sort(ORDERS.get(query.sort) ?? best);
    const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE)), page = Math.min(Math.max(1, query.page), pages);
    const results = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(m => ({ id: m.shelf.work.id, why: why(m.shelf, wish, pressed) }));
    return { total: found.length, page, pages, results, understood: wish.understood, ignored: wish.ignored };
  }

  /** The filters a buyer pressed. Anything unknown counts as not pressed. */
  private pressed(q: Query): Pressed {
    const one = (known: Map<string, string>, value: string | null) => value != null && known.has(value) ? value : null;
    return {
      feelings: new Set(q.feelings?.filter(f => LEX.feelings.has(f))), size: one(LEX.sizes, q.size), kind: one(LEX.kinds, q.kind), color: one(LEX.colors, q.color), artist: one(this.shop.artists, q.artistId),
      max: q.max == null || q.max < 0 ? null : { cents: q.max, say: `up to ${LEX.money(q.max)}` }, available: q.available,
    };
  }

  /** Other works that feel like this one, closest first. */
  alike(id: string, count: number): string[] {
    const one = this.shop.shelves.find(s => s.work.id === id);
    if (!one || count <= 0) return [];
    const close: Match[] = [];
    for (const shelf of this.shop.shelves) {
      const met = 4 * shared(one.feelings, shelf.feelings) + 3 * shared(one.subjects, shelf.subjects) + 2 * shared(one.colors, shelf.colors);
      if (shelf !== one && met > 0) close.push({ shelf, met, strength: 0, inStock: shelf.inStock, price: 0 });
    }
    // At most two works by one artist, so a prolific one doesn't fill the row. The rest only fill what stays empty.
    const each = new Map<string, number>(), first: string[] = [], rest: string[] = [];
    for (const { shelf: { work } } of close.sort(best)) {
      const n = (each.get(work.artistId) ?? 0) + 1;
      each.set(work.artistId, n);
      (n <= 2 ? first : rest).push(work.id);
    }
    return [...first, ...rest].slice(0, count);
  }
}

const shared = (a: Set<string> | Map<string, string>, b: Set<string> | Map<string, string>) => [...a.keys()].filter(x => b.has(x)).length;
const top = (w: Wish, p: Pressed): Price | null => !w.max || p.max && p.max.cents < w.max.cents ? p.max : w.max;

/** Checks every hard limit, then counts what else the work meets. Null when it doesn't belong in the results. */
function match(shelf: Shelf, w: Wish, p: Pressed): Match | null {
  const { work } = shelf;
  if (w.kinds.size && !w.kinds.has(work.kind) || p.kind && p.kind !== work.kind) return null;
  if (w.artists.size && !w.artists.has(work.artistId) || p.artist != null && p.artist !== work.artistId) return null;
  if (p.color && !shelf.colors.has(p.color) || w.nots.some(n => denies(shelf, n))) return null;

  const felt = shared(p.feelings, shelf.feelings), asked = w.soft.flatMap(soft => meets(shelf, soft) ?? []);
  if (p.feelings.size && !felt || w.soft.length && !asked.length) return null;

  // One choice must fit every limit at once: a small print and a cheap original don't make a small cheap work.
  const fits = work.choices.filter(c => allows(c, w, p)), stocked = fits.filter(c => c.stock > 0), inStock = stocked.length > 0;
  if (!fits.length) return null;
  return { shelf, met: felt + asked.length, strength: asked.reduce((sum, m) => sum + m.strength, 40 * felt), inStock, price: Math.min(...(inStock ? stocked : fits).map(c => c.price)) };
}

function allows(c: Choice, w: Wish, p: Pressed): boolean {
  const max = top(w, p), size = LEX.size(c.width, c.height);
  // A price only counts when it can still be paid.
  if (c.stock <= 0 && (max || w.min || p.available)) return false;
  if (max && c.price > max.cents || w.min && c.price < w.min.cents) return false;
  if (w.sizes.size && !w.sizes.has(size) || p.size && p.size !== size) return false;
  if (w.shapes.size && ![...w.shapes].some(shape => shaped(shape, c)) || !w.reaches.every(r => reaches(r, c))) return false;
  return !w.nots.some(n => n.type === 'size' && n.value === size || n.type === 'shape' && shaped(n.value, c));
}

function shaped(shape: string, { width, height }: Choice): boolean {
  if (shape === 'tall') return height * 10 >= width * 11;
  if (shape === 'wide') return width * 10 >= height * 11;
  return Math.abs(width - height) * 20 <= Math.max(width, height);
}

function reaches({ axis, low, high }: Reach, { width, height }: Choice): boolean {
  const longer = Math.max(width, height), shorter = Math.min(width, height);
  if (axis === 'fit') return longer <= Math.max(low, high) + SLACK && shorter <= Math.min(low, high) + SLACK;
  if (axis === 'over') return longer >= Math.max(low, high) - SLACK && shorter >= Math.min(low, high) - SLACK;
  const side = axis === 'width' ? width : axis === 'height' ? height : longer;
  return side >= low - SLACK && (high === 0 || side <= high + SLACK);
}

/** Whether the work has what the buyer said no to. An artist's story is not checked, because "no flowers here" also has the word. */
function denies(s: Shelf, { type, value }: Not): boolean {
  if (type === 'feeling') return s.feelings.has(value);
  if (type === 'color') return s.colors.has(value);
  if (type === 'kind') return s.work.kind === value;
  if (type === 'artist') return s.work.artistId === value;
  const how = type === 'subject' ? subject(s, value)?.how : undefined;
  return how !== undefined && how !== 'wrote';
}

function meets(s: Shelf, { sort, value, place }: Soft): Meets | null {
  if (sort === 'subject') return subject(s, value);
  if (sort === 'title') return s.title === value ? { how: 'title', strength: 100, key: value } : null;
  if (sort === 'color') return s.colors.has(value) ? { how: 'tag', strength: 30, key: value } : null;
  if (s.feelings.has(value)) return { how: 'tag', strength: place ? 20 : 40, key: value };
  // A room that suggests a feeling, found only in a word of the artist's, is too thin a thread.
  const key = `feeling:${value}`;
  return !place && s.wrote.has(key) ? { how: 'wrote', strength: 15, key } : null;
}

/** The strongest way a work shows a subject: its own subjects, its title, what it is made with, then the artist's words. */
function subject(s: Shelf, value: string): Meets | null {
  const all = [value, ...LEX.wider.get(value) ?? []];
  const by = (how: Meets['how'], strength: number, key: string | undefined): Meets | null => key === undefined ? null : { how, strength, key };
  return by('tag', 40, all.find(k => s.subjects.has(k))) ?? by('title', 30, all.find(k => s.titled.has(k))) ?? by('medium', 30, s.madeWith.has(value) ? value : undefined) ?? by('wrote', 15, all.find(k => s.wrote.has(k)));
}

/** One short true line, built only from what matched. */
function why(s: Shelf, w: Wish, p: Pressed): string {
  const { work } = s, feelings = new Set<string>(), colors = new Set<string>(), shown = new Set<string>(), said = new Set<string>(), hints = new Set<string>();
  const feeling = (key: string) => LEX.feelings.get(key)!;
  let quote: string | null = null, titled = false, medium = false;
  for (const f of p.feelings) if (s.feelings.has(f)) feelings.add(feeling(f).toLowerCase());
  if (p.color) colors.add(p.color);
  for (const soft of w.soft) {
    const m = meets(s, soft);
    if (m?.how === 'title') titled = true;
    else if (m?.how === 'medium') medium = true;
    else if (m?.how === 'wrote' && quote === null) {
      quote = s.quote(s.wrote.get(m.key)!);
      if (soft.sort === 'feeling') feelings.add(feeling(soft.value).toLowerCase());
    } else if (m?.how === 'tag') {
      const say = LEX.subjectSay.get(m.key);
      if (soft.sort === 'color') colors.add(LEX.colors.get(soft.value)!.toLowerCase());
      else if (soft.sort === 'subject') { if (say) said.add(say); else shown.add(LEX.withArticle(s.subjects.get(m.key)!)); }
      else if (!soft.place) feelings.add(feeling(soft.value).toLowerCase());
      else hints.add(`${feeling(soft.value)}, which suits ${soft.place.say}`);
    }
  }
  const parts = [...feelings, ...colors], fit = work.choices.find(c => allows(c, w, p))!;
  if (w.sizes.size || p.size) parts.push(LEX.size(fit.width, fit.height));
  parts.push(...[...w.shapes].filter(shape => shaped(shape, fit)), ...said);
  const about: string[] = [];
  if (medium) about.push(`in ${small(work.medium)}`);
  if (shown.size) about.push(`with ${list([...shown])}`);
  if (titled) about.push(`called "${work.title}"`);
  if (w.artists.size || p.artist != null) about.push(`by ${work.artistName}`);
  // "a painting with boats by Ines", but "with boats, and under $50" when no kind was asked for.
  if (w.kinds.size || p.kind) parts.push([LEX.kindSay.get(work.kind), ...about].join(' '));
  else parts.push(...about);
  parts.push(...w.reaches.map(r => r.say));
  const max = top(w, p);
  if (w.min) parts.push(w.min.say);
  if (max && max.say !== w.min?.say) parts.push(max.say);

  // What the buyer said no to is only worth saying when nothing else is.
  if (!parts.length && !hints.size && quote === null) parts.push(...w.nots.map(n => n.say));
  const sentences = [...hints];
  if (parts.length) sentences.push(capital(list(parts)));
  if (quote !== null) sentences.push(`The artist wrote "${quote}"`);
  return sentences.join('. ');
}
