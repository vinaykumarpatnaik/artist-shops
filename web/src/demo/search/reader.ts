import type { Part } from '../../shared/types.ts';
import type { Amount, How } from './amount.ts';
import { amountAt } from './amount.ts';
import * as LEX from './lexicon.ts';
import type { Shop } from './shop.ts';
import type { Token } from './words.ts';
import { capital, cut, fold, is, millimeters, number, over, said, split, stem, wordAt } from './words.ts';

/** Something to rank by. `place` is the room or occasion that suggested a feeling, or null when the buyer named the feeling. */
export interface Soft { sort: 'feeling' | 'color' | 'subject' | 'title'; value: string; place: LEX.Place | null }
/** A length limit on one choice, in millimeters. `fit` and `over` are for a frame of `low` by `high`; otherwise 0 is no limit at that end. */
export interface Reach { axis: Amount['axis'] | 'over'; low: number; high: number; say: string }
/** One end of a price range. Two ends with the same words, like "around $50", are said once. */
export interface Price { cents: number; say: string }
export interface Not { type: LEX.Type; value: string; say: string }

/** What a buyer asked for, sorted into hard limits and things to rank by. */
export interface Wish {
  soft: Soft[]; sizes: Set<string>; kinds: Set<string>; artists: Set<string>; shapes: Set<string>; reaches: Reach[]; nots: Not[];
  min: Price | null; max: Price | null; understood: Part[]; ignored: string[];
}

/** A phrase with a meaning. `own` marks a word that only this shop's works gave a meaning. */
interface Term { type: LEX.Type; value: string; start: number; end: number; own: boolean }

const MOST_TEXT = 200;
/** How many small words may stand between "no" and the thing it is about. */
const NOT_REACH = 4;
const TERMS = new Set<LEX.Type>(['feeling', 'color', 'kind', 'technique', 'size', 'shape', 'subject']);
/** "Nothing over $50" is up to $50. */
const TURNED: Record<How, How> = { below: 'from', upTo: 'above', above: 'upTo', from: 'below', around: 'around', between: 'between' };

const near = (value: number, percent: number) => over(value * percent + 50, 100);

/** Reads a buyer's words from left to right, longest known phrase first. A pressed feeling is as good as a typed one, so rooms suggest nothing then. */
export const readWish = (shop: Shop, text: string, feelingPressed: boolean): Wish => new Reader(shop, cut(text, MOST_TEXT)).read(feelingPressed);

class Reader {
  private readonly shop: Shop;
  private readonly text: string;
  private readonly t: Token[];
  private readonly inTitle: boolean[] = [];
  private readonly wish: Wish = { soft: [], sizes: new Set(), kinds: new Set(), artists: new Set(), shapes: new Set(), reaches: [], nots: [], min: null, max: null, understood: [], ignored: [] };
  // Both keep the word they start at, so the answer has the buyer's order.
  private parts: { start: number; part: Part }[] = [];
  private readonly left: { start: number; words: string }[] = [];
  private readonly hints: { start: number; end: number; place: LEX.Place }[] = [];
  private cheap: { start: number; end: number } | null = null;
  /** The word that says "no", while it still waits for what it is about; -1 otherwise. */
  private not = -1;
  private notSkipped = 0;

  constructor(shop: Shop, text: string) {
    this.shop = shop;
    this.text = text;
    this.t = split(text).map(k => k.sort === 'word' ? { ...k, word: shop.spelled(k.word) } : k);
  }

  read(feelingPressed: boolean): Wish {
    this.titles();
    for (let i = 0; i < this.t.length;) i = this.step(i);
    this.finish(feelingPressed);
    return this.wish;
  }

  /** Words inside a title can only help the ranking: "Small Harbor" must not hide a large work of that name. */
  private titles(): void {
    for (let i = 0; i < this.t.length;) {
      const title = this.shop.title(this.t, i);
      if (!title) { i++; continue; }
      if (this.addSoft('title', title.value)) this.understood('subject', title.value, `"${this.shop.titleAs.get(title.value)}"`, i, title.end);
      for (; i < title.end; i++) this.inTitle[i] = true;
    }
  }

  /** Reads what starts at word `i` and answers where to go on. */
  private step(i: number): number {
    const { t, inTitle } = this;
    if (is(t, i, 'comma') || is(t, i, 'stop')) { this.not = -1; return i + 1; }
    if (!inTitle[i]) {
      const artist = is(t, i, 'word') ? this.shop.artist(t, i) : null;
      if (artist) { this.artists(artist.value, i, artist.end); this.not = -1; return artist.end; }
      const amount = amountAt(t, i);
      if (amount) { this.amount(amount, i); this.not = -1; return amount.end; }
    }
    if (is(t, i, 'number') && !inTitle[i] && !LEX.counted.has(wordAt(t, i + 1))) this.leaveOut(i, i + 1);
    if (!is(t, i, 'word')) return i + 1;

    const hit = LEX.meaning(t, i), type = hit?.value.type, word = wordAt(t, i);
    if (hit && type === 'hedge') {
      const next = this.term(hit.end)?.type;
      if (next === 'feeling' || next === 'color') return hit.end;
    }
    if (this.aboutTheRoom(i)) { this.not = -1; return i + 1; }
    const term = this.term(i);
    if (term) {
      if (this.not < 0) { this.yes(term); return term.end; }
      this.no(term, this.not);
      this.not = -1;
      return this.more(term);
    }
    if (hit && type === 'negation') { if (!inTitle[i]) { this.not = i; this.notSkipped = 0; } return hit.end; }
    if (hit && (type === 'place' || type === 'cheap')) {
      if (this.not < 0 && !inTitle[i]) {
        if (type === 'cheap') this.cheap ??= { start: i, end: hit.end };
        else this.hints.push({ start: i, end: hit.end, place: LEX.places[Number(hit.value.value)]! });
      }
      this.not = -1;
      return hit.end;
    }
    if (hit) {
      if (LEX.negationEnds.has(word) || ++this.notSkipped > NOT_REACH) this.not = -1;
      return type === 'hedge' ? i + 1 : hit.end;
    }
    this.not = -1;
    if (word.length > 1 && !inTitle[i]) this.leaveOut(i, i + 1);
    return i + 1;
  }

  /** "A gloomy hallway" is what they have, not what they want. */
  private aboutTheRoom(i: number): boolean {
    return LEX.roomMoods.has(wordAt(this.t, i)) && is(this.t, i + 1, 'word') && (LEX.rooms.has(wordAt(this.t, i + 1)) || LEX.meaning(this.t, i + 1)?.value.type === 'place');
  }

  /** What the phrase at `i` asks for, or null. A shade belongs to its color: "dark blue" is not moody. */
  private term(i: number): Term | null {
    const { t } = this;
    if (!is(t, i, 'word')) return null;
    let j = i;
    while (LEX.shades.has(wordAt(t, j))) j++;
    const color = j > i && is(t, j, 'word') ? LEX.meaning(t, j) : null;
    if (color?.value.type === 'color') return { ...color.value, start: i, end: color.end, own: false };
    const hit = LEX.meaning(t, i);
    if (hit) return TERMS.has(hit.value.type) ? { ...hit.value, start: i, end: hit.end, own: false } : null;
    const value = stem(wordAt(t, i));
    return !this.inTitle[i] && this.shop.has('subject', value) ? { type: 'subject', value, start: i, end: i + 1, own: true } : null;
  }

  private yes(term: Term): void {
    const { type, value, start, end } = term, titled = this.inTitle[start], { wish } = this;
    // A technique that some work here uses is ranked by. Otherwise it still says what kind of work is meant.
    const kind = type === 'kind' ? value : type === 'technique' && !this.shop.has(type, value) ? LEX.techniques.get(value)! : null;
    if (kind) { if (!titled && added(wish.kinds, kind)) this.understood('kind', kind, LEX.kinds.get(kind)!, start, end); }
    else if (type === 'size' || type === 'shape') { if (!titled && added(type === 'size' ? wish.sizes : wish.shapes, value)) this.understood('size', value, this.label(term), start, end); }
    else if (!this.shop.has(type, value)) this.leaveOut(start, end);
    else {
      const sort = type === 'feeling' || type === 'color' ? type : 'subject';
      if (this.addSoft(sort, value)) this.understood(sort, value, this.label(term), start, end);
    }
  }

  private wants(sort: string, value: string): boolean { return this.wish.soft.some(s => s.sort === sort && s.value === value); }

  private addSoft(sort: Soft['sort'], value: string, place: LEX.Place | null = null): boolean {
    if (this.wants(sort, value)) return false;
    this.wish.soft.push({ sort, value, place });
    return true;
  }

  /** `from` is the word that says no, or the first word of the term itself in a list like "no red, pink or orange". */
  private no(term: Term, from: number): void {
    const label = this.label(term).toLowerCase(), type = term.type === 'technique' ? 'subject' : term.type;
    this.deny(type, term.value, type === 'color' || type === 'subject' ? `no ${label}` : `not ${type === 'kind' ? LEX.kindSay.get(term.value) : label}`, from, term.end);
  }

  private deny(type: LEX.Type, value: string, say: string, from: number, end: number): void {
    if (this.wish.nots.some(n => n.type === type && n.value === value)) return;
    this.wish.nots.push({ type, value, say });
    this.understood('not', `${type}:${value}`, capital(say), from, end);
  }

  /**
   * "No" also covers what "or" joins to it, commas before that "or" included. "And" carries on for things ("no cats and dogs")
   * but not for feelings, because "not dark and calm" asks for calm. Answers the word to go on from.
   */
  private more(first: Term): number {
    const { t } = this, joint = (i: number) => LEX.or.has(wordAt(t, i)) || LEX.and.has(wordAt(t, i));
    let i = first.end, done = i, waiting: Term[] = [];
    while (i < t.length) {
      const comma = is(t, i, 'comma');
      if (comma) i++;
      const or = LEX.or.has(wordAt(t, i)), and = LEX.and.has(wordAt(t, i));
      if (or || and) i++;
      if (!comma && !or && !and) break;
      while (!joint(i) && this.isFiller(i)) i++;
      const next = this.term(i);
      if (!next || next.type !== first.type || this.inTitle[i]) break;
      waiting.push(next);
      i = next.end;
      if (or || and && (next.type !== 'feeling' || next.value === first.value)) {
        for (const w of waiting) this.no(w, w.start);
        waiting = [];
        done = i;
      } else if (and) break;
    }
    return done;
  }

  private isFiller(i: number): boolean { return is(this.t, i, 'word') && LEX.meaning(this.t, i)?.value.type === 'filler' && !LEX.negationEnds.has(wordAt(this.t, i)); }

  private label({ type, value, start, own }: Term): string {
    const labels = type === 'feeling' ? LEX.feelings : type === 'color' ? LEX.colors : type === 'kind' ? LEX.kinds : type === 'size' ? LEX.sizes : type === 'shape' ? LEX.shapes : null;
    return labels?.get(value) ?? capital(own ? wordAt(this.t, start) : value);
  }

  private artists(ids: string[], start: number, end: number): void {
    for (const id of ids) {
      const name = this.shop.artists.get(id)!;
      if (this.not >= 0) this.deny('artist', id, `not by ${name}`, this.not, end);
      else if (added(this.wish.artists, id)) this.understood('artist', id, name, start, end);
    }
  }

  private amount(a: Amount, start: number): void {
    const how = this.not < 0 ? a.how : TURNED[a.how], from = this.not < 0 ? start : this.not;
    if (!a.unit) this.price(how, a.first, a.second, from, a.end);
    else if (a.frame) {
      const least = how === 'from' || how === 'above', w = millimeters(a.first, a.unit), h = millimeters(a.second, a.unit);
      this.reach(least ? 'over' : 'fit', w, h, `${least ? 'at least' : 'within'} ${a.frame}`, `${w}x${h}`, from, a.end);
    } else this.length(how, a, a.unit, from);
  }

  private price(how: How, cents: number, most: number, from: number, end: number): void {
    const sum = LEX.money(cents);
    switch (how) {
      case 'below': return this.atMost(Math.max(0, cents - 1), `under ${sum}`, `Under ${sum}`, from, end);
      case 'above': return this.atLeast(cents + 1, `over ${sum}`, `Over ${sum}`, from, end);
      case 'from': return this.atLeast(cents, `${sum} or more`, `${sum} or more`, from, end);
      case 'around': return this.range(near(cents, 80), near(cents, 120), `around ${sum}`, from, end);
      case 'between': return this.range(cents, most, `between ${sum} and ${LEX.money(most)}`, from, end);
      default: return this.atMost(cents, `up to ${sum}`, `Up to ${sum}`, from, end);
    }
  }

  private range(low: number, high: number, say: string, from: number, end: number): void {
    this.atLeast(low, say, `From ${LEX.money(low)}`, from, end);
    this.atMost(high, say, `Up to ${LEX.money(high)}`, from, end);
  }

  /** The tightest price wins. */
  private atMost(cents: number, say: string, label: string, from: number, end: number): void {
    if (!this.wish.max || cents < this.wish.max.cents) this.wish.max = { cents, say };
    this.understood('max', String(cents), label, from, end);
  }

  private atLeast(cents: number, say: string, label: string, from: number, end: number): void {
    if (!this.wish.min || cents > this.wish.min.cents) this.wish.min = { cents, say };
    this.understood('min', String(cents), label, from, end);
  }

  private length(how: How, a: Amount, unit: string, from: number): void {
    const mm = millimeters(a.first, unit), sum = `${number(a.first)} ${unit}`, side = a.axis === 'width' ? ' wide' : a.axis === 'height' ? ' tall' : '';
    const [low, high, say] = how === 'above' || how === 'from' ? [mm, 0, `at least ${sum}`]
      : how === 'around' ? [near(mm, 80), near(mm, 120), `around ${sum}`]
      : how === 'between' ? [mm, millimeters(a.second, unit), `between ${number(a.first)} and ${number(a.second)} ${unit}`]
      : [0, mm, `up to ${sum}`];
    this.reach(a.axis, low, high, say + side, `${low || ''}-${high || ''}`, from, a.end);
  }

  private reach(axis: Reach['axis'], low: number, high: number, say: string, value: string, from: number, end: number): void {
    this.wish.reaches.push({ axis, low, high, say });
    this.understood('size', `${axis}:${value}`, capital(say), from, end);
  }

  private finish(feelingPressed: boolean): void {
    const { wish } = this;
    // "Cheap" only speaks when the buyer gave no top price of their own.
    if (this.cheap && !wish.max) this.price('upTo', LEX.cheapUpTo, 0, this.cheap.start, this.cheap.end);
    // A yes beats a no about the same thing: "moody but not dark" wants moody.
    wish.nots = wish.nots.filter(({ type, value }) => !(type === 'kind' ? wish.kinds.has(value) : type === 'size' ? wish.sizes.has(value) : type === 'shape' ? wish.shapes.has(value)
      : type === 'artist' ? wish.artists.has(value) : this.wants(type, value)));
    const kept = new Set(wish.nots.map(n => `${n.type}:${n.value}`));
    this.parts = this.parts.filter(({ part }) => part.type !== 'not' || kept.has(part.value));
    // A room or an occasion suggests a feeling only when the buyer named none.
    if (!feelingPressed && !wish.soft.some(s => s.sort === 'feeling')) {
      for (const { start, end, place } of this.hints) {
        if (kept.has(`feeling:${place.feeling}`)) continue;
        if (!this.shop.has('feeling', place.feeling)) this.leaveOut(start, end);
        else if (this.addSoft('feeling', place.feeling, place)) this.understood('feeling', place.feeling, LEX.feelings.get(place.feeling)!, start, end);
      }
    }
    wish.understood = this.parts.sort((a, b) => a.start - b.start).map(p => p.part);
    const seen = new Set<string>();
    wish.ignored = this.left.sort((a, b) => a.start - b.start).map(w => w.words).filter(w => added(seen, fold(w)));
  }

  private understood(type: Part['type'], value: string, label: string, start: number, end: number): void { this.parts.push({ start, part: { type, value, label, from: said(this.text, this.t, start, end) } }); }
  private leaveOut(start: number, end: number): void { this.left.push({ start, words: said(this.text, this.t, start, end) }); }
}

/** Adds to a set and says whether it was new. */
function added<T>(set: Set<T>, value: T): boolean {
  const before = set.size;
  return set.add(value).size > before;
}
