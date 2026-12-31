import type { Draft } from '../../shared/types.ts';
import { amountAt, sumAt } from './amount.ts';
import * as LEX from './lexicon.ts';
import type { Token } from './words.ts';
import { capital, cut, fold, is, joined, millimeters, number, said, split, wordAt } from './words.ts';

/** Longer texts are cut here. Everything below reads the words once and looks only a few words ahead, so time grows with the length and no faster. */
const MOST_TEXT = 4000;
const LONGEST_TITLE = 80, MOST_FEELINGS = 3, MOST_COLORS = 4, MOST_SUBJECTS = 6;

const { listing, questions } = LEX;
const phrases = (words: string[]) => new LEX.Phrases<true>().addAll(words, true);
const TITLE = phrases(listing.titleWords), TITLE_SURE = phrases(listing.titleSure), TITLE_OBJECT = phrases(listing.titleObjects), EDITION_OF = phrases(listing.editionOf), COPIES = phrases(listing.copies),
  NOT_FOR_SALE = phrases(listing.notForSale), PRICE = phrases(listing.priceWords), NOT_PRICE = phrases(listing.notPrice), VERBS = LEX.named(listing.verbs);
const TITLE_SUBJECTS = new Set(listing.titleSubjects), TITLE_SKIPS = new Set(listing.titleSkips), TITLE_JOINS = new Set(listing.titleJoins), TITLE_STOPS = new Set(listing.titleStops), SPEECH = new Set(listing.speech),
  NOT_NOUNS = new Set(listing.notNouns), KIND_WORDS = new Set(listing.kindWords), SOLO = new Set(listing.soloMediums), SURFACES = new Set(listing.surfaces), ON = new Set(listing.on), PRINT = new Set(listing.print),
  ORIGINAL = new Set(listing.original), LEFT = new Set(listing.left), NOT_SIZE = new Set(listing.notSize), BETWEEN_PRICE = new Set(listing.betweenPrice), YEAR_WORDS = new Set(listing.yearWords), SQUARE = new Set(listing.square);
const CLOSES: Record<string, string> = { '"': '"', '\u201C': '\u201D', "'": "'", '\u2018': '\u2019' };

// Space as Java has it: no-break spaces are not space, and four old control characters are.
const SPACE = '\\t-\\r\\x1C-\\x20\\u1680\\u2000-\\u2006\\u2008-\\u200A\\u2028\\u2029\\u205F\\u3000';
const IS_SPACE = new RegExp(`[${SPACE}]`), ENDS = new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, 'g');
const strip = (text: string) => text.replace(ENDS, '');
const isLetter = (c: string) => /^\p{L}$/u.test(c);

/** A run of words, by number: from `start` up to and without `end`. */
interface Span { start: number; end: number }
const NOWHERE: Span = { start: 0, end: 0 };
const within = (s: Span, i: number) => i >= s.start && i < s.end;

/** A way to buy the work. -1 and 0 are for what wasn't said. */
interface Offer extends Span { label: string; size: string | null; width: number; height: number; price: number; stock: number; edition: number }
const offer = (): Offer => ({ start: Infinity, end: 0, label: '', size: null, width: 0, height: 0, price: -1, stock: -1, edition: -1 });
function take(o: Offer, start: number, end: number): void { o.start = Math.min(o.start, start); o.end = Math.max(o.end, end); }
/** The print the words are about now: the last one, or a new one when that already has this said. */
function current(prints: Offer[], taken: (last: Offer) => boolean): Offer {
  const last = prints.at(-1);
  if (last && !taken(last)) return last;
  const next = offer();
  prints.push(next);
  return next;
}

const sane = (mm: number) => mm >= 10 && mm <= 20_000;

/** The artist's text with stray spaces and empty lines taken out and a capital at the start. Nothing else changes. */
const tidy = (text: string) => capital(strip(text.replace(/\r\n?/g, '\n').replace(/[ \t\u00A0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')));

/**
 * Turns an artist's own words into a first draft of a listing, the same as services/search does it. It only uses what they said, and asks about the rest.
 * A choice has no sku yet, and leaves out what wasn't said.
 */
export const draftListing = (words: string): Draft => new ListingHelp(cut(words, MOST_TEXT)).draft();

class ListingHelp {
  private readonly text: string;
  private readonly t: Token[];
  private readonly work: Record<string, unknown> = {};
  private readonly from: Record<string, string> = {};
  private readonly missing: Draft['missing'] = [];
  private titleAt = NOWHERE;
  private mediumAt = NOWHERE;
  private mediumKind: string | undefined;
  private unitAsk: string | null = null;

  constructor(text: string) {
    this.text = text;
    this.t = split(text);
  }

  draft(): Draft {
    this.title();
    this.medium();
    this.kind();
    this.year();
    this.sizesAndPrices();
    this.tags();
    const own = tidy(this.text);
    if (own) this.work.words = own;
    this.ask('alt', 'alt');
    return { work: this.work as Draft['work'], from: this.from, missing: this.missing };
  }

  // Title: only when they named the work.

  private title(): void {
    const { t, text } = this;
    for (let i = 0; i < t.length; i++) {
      const sure = TITLE_SURE.at(t, i), said = sure ?? TITLE.at(t, i);
      if (!said) continue;
      const object = TITLE_OBJECT.at(t, said.end);
      // "My dog is called Biscuit" names the dog, so "called" must be about the work.
      if (!sure && !object && !this.aboutTheWork(i)) continue;
      let next = object?.end ?? said.end;
      if (this.isColon(next)) next++;
      if (this.quoted(t[next - 1]!.end) || this.named(next)) return;
    }
    for (const mark of ['"', '\u201C']) {
      for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + 1)) {
        // 24" is a size, and what someone said is not a title.
        if (at > 0 && !IS_SPACE.test(text.charAt(at - 1)) && text.charAt(at - 1) !== '(') continue;
        if (at + 1 >= text.length || !/[a-z]/.test(text.charAt(at + 1)) && !SPEECH.has(this.wordBefore(at)) && this.quoted(at)) return;
      }
    }
    this.ask('title', 'title');
  }

  private aboutTheWork(i: number): boolean {
    let j = i - 1;
    while (TITLE_SKIPS.has(wordAt(this.t, j))) j--;
    if (j < 0 || this.isMark(j) || TITLE_SUBJECTS.has(wordAt(this.t, j))) return true;
    const type = LEX.meaning(this.t, j)?.value.type;
    return type === 'kind' || type === 'technique';
  }

  private wordBefore(at: number): string {
    // The text is short and this runs once per quote mark, so look back over a few characters only.
    let end = at;
    while (end > 0 && at - end < 3 && !isLetter(this.text.charAt(end - 1))) end--;
    let start = end;
    while (start > 0 && end - start < 20 && isLetter(this.text.charAt(start - 1))) start--;
    return fold(this.text.slice(start, end));
  }

  /** Takes a title in quote marks that opens at or just after place `at`. */
  private quoted(at: number): boolean {
    const { text } = this;
    while (text.charAt(at) === ' ' || text.charAt(at) === ':') at++;
    const close = CLOSES[text.charAt(at)];
    if (!close) return false;
    for (let end = at + 1; end < text.length && end - at <= LONGEST_TITLE + 1 && text.charAt(end) !== '\n'; end++) {
      // The apostrophe in "Mother's" doesn't close anything.
      if (text.charAt(end) !== close || (close === "'" || close === '\u2019') && isLetter(text.charAt(end + 1))) continue;
      const name = strip(text.slice(at + 1, end)).replace(/[,.]+$/, '');
      return /(?![\u{10000}-\u{10FFFF}])[\p{L}\p{Nd}]/u.test(name) && this.setTitle(name, at, end);
    }
    return false;
  }

  /** Takes a title without quote marks: words with capitals and the small words between them, or a few words up to the next mark. */
  private named(i: number): boolean {
    const { t } = this, isName = (j: number) => is(t, j, 'word') || is(t, j, 'number');
    if (!isName(i)) return false;
    const capitals = this.capitalAt(i);
    let end = i;
    // Only a space or a hyphen may stand between two words.
    for (let j = i; j - i < 10 && isName(j) && (j === i || t[j]!.start - t[j - 1]!.end <= 1); j++) {
      const w = wordAt(t, j);
      if (j > i && (w === 'i' || !capitals && TITLE_STOPS.has(w))) break;
      if (capitals && !this.capitalAt(j) && !is(t, j, 'number')) { if (TITLE_JOINS.has(w)) continue; break; }
      end = j + 1;
    }
    if (end === i || !capitals && end - i > 6) return false;
    return this.setTitle(this.said(i, end), t[i]!.start, t[end - 1]!.end);
  }

  private setTitle(name: string, start: number, end: number): boolean {
    if (name.length > LONGEST_TITLE) return false;
    const { t } = this;
    let first = 0;
    while (first < t.length && t[first]!.start < start) first++;
    let last = first;
    while (last < t.length && t[last]!.end <= end) last++;
    this.titleAt = { start: first, end: last };
    this.set('title', name, name);
    return true;
  }

  private capitalAt(i: number): boolean { return /^\p{Uppercase}$/u.test(this.text.charAt(this.t[i]!.start)); }

  // What it is and what it is made with.

  private medium(): void {
    const { t } = this;
    for (let i = 0; i < t.length; i++) {
      const hit = within(this.titleAt, i) ? null : LEX.meaning(t, i);
      if (hit?.value.type !== 'technique') continue;
      let end = hit.end;
      // "ink and pencil"
      for (let n = 0; n < 3 && LEX.and.has(wordAt(t, end)); n++) {
        const other = LEX.meaning(t, end + 1);
        if (other?.value.type !== 'technique') break;
        end = other.end;
      }
      const kindSaid = KIND_WORDS.has(wordAt(t, end)), rest = kindSaid ? end + 1 : end, surface = this.surface(rest);
      if (!surface && (this.mediumAt.end > 0 || !kindSaid && !SOLO.has(hit.value.value) && wordAt(t, i - 1) !== 'in')) continue;
      this.mediumAt = { start: i, end: surface || rest };
      this.mediumKind = LEX.techniques.get(hit.value.value);
      const made = this.said(i, end) + (surface ? ` ${this.said(rest, surface)}` : '');
      this.set('medium', capital(made.replace(/[ \t-\r]+/g, ' ')), this.said(i, surface || rest));
      if (surface) return;
      i = end - 1;
    }
  }

  /** Where "on recycled cotton paper" ends when it starts at word `i`, or 0. */
  private surface(i: number): number {
    const { t } = this, on = ON.has(wordAt(t, i));
    if (!on && !SURFACES.has(wordAt(t, i))) return 0;
    let found = 0;
    for (let j = on ? i + 1 : i; j < i + 5 && is(t, j, 'word'); j++) {
      if (SURFACES.has(wordAt(t, j))) found = j + 1;
      else if (found || LEX.and.has(wordAt(t, j))) break;
    }
    return found;
  }

  private kind(): void {
    const { t } = this;
    let best: string | null = null, rank = 9, where = NOWHERE;
    for (let i = 0; i < t.length && rank > 1; i++) {
      if (!is(t, i, 'word') || within(this.titleAt, i)) continue;
      const w = wordAt(t, i), before = wordAt(t, i - 1), verb = VERBS.at(t, i), hit = LEX.meaning(t, i);
      let kind: string | null = null, r = 9, end = i + 1;
      if (verb && (!NOT_NOUNS.has(before) || before === 'i' || before === 'we')) { kind = verb.value; r = 2; end = verb.end; }
      else if (hit?.value.type === 'kind' && !NOT_NOUNS.has(before)) {
        kind = hit.value.value;
        end = hit.end;
        // "Edition of 25 prints" or "also as a print" is a way to buy the work, not what it is.
        const offered = kind === 'print' && (w.endsWith('s') || before === 'as' || wordAt(t, i - 2) === 'as');
        r = offered ? 4 : w.endsWith('s') || SURFACES.has(w) ? 3 : 1;
      } else if (hit?.value.type === 'technique' && LEX.techniques.get(hit.value.value) === 'print' && !NOT_NOUNS.has(before)) {
        // A linocut is a print, whatever ink and paper it is made with.
        kind = 'print';
        end = hit.end;
        r = 2;
      } else if (PRINT.has(w)) { kind = 'print'; r = 4; }
      if (r < rank) { best = kind; rank = r; where = { start: i, end }; }
    }
    if (rank > 2 && this.mediumKind) { best = this.mediumKind; where = this.mediumAt; }
    // "$300 for the original, $45 prints" doesn't say what the original is.
    if (rank === 4 && this.saysOriginal()) best = null;
    if (best) this.set('kind', best, this.said(where.start, where.end)); else this.ask('kind', 'kind');
  }

  private year(): void {
    const { t } = this;
    let made = -9;
    for (let i = 0; i < t.length; i++) {
      if (is(t, i, 'stop') && !this.isColon(i)) { made = this.alone(i + 1) ? i : -9; continue; }
      if (YEAR_WORDS.has(wordAt(t, i))) made = i;
      // "painted in the winter of 2023" or ", 2024." but not "a photo from 1998".
      if (within(this.titleAt, i) || !this.isYear(i) || i - made > 6 && !this.alone(i)) continue;
      this.set('year', Number(wordAt(t, i)), this.said(i, i + 1));
      return;
    }
  }

  private isYear(i: number): boolean {
    const { t } = this;
    if (!is(t, i, 'number') || !/^(?:19|20)[0-9]{2}$/.test(this.said(i, i + 1)) || is(t, i - 1, 'money') || LEX.times.has(wordAt(t, i - 1)) || LEX.times.has(wordAt(t, i + 1))) return false;
    const read = sumAt(t, i);
    return !!read && !read.money && (!read.unit || read.unit === 'in');
  }

  /** A year with marks or an end on both sides, as in a caption. */
  private alone(i: number): boolean { return this.isYear(i) && (i === 0 || this.isMark(i - 1)) && (i + 1 === this.t.length || this.isMark(i + 1)); }

  // Sizes, prices and ways to buy.

  /** Reads sizes, prices and counts in order. Each belongs to the original until the text turns to prints, and back. */
  private sizesAndPrices(): void {
    const { t } = this, isPrint = this.work.kind === 'print';
    // For a print, the first size is the work's own and there may be no original to sell.
    const onlyPrints = isPrint && !this.saysOriginal(), unitElsewhere = this.unitSaid(), original = offer(), prints: Offer[] = [];
    let print = onlyPrints, gone = false, width = 0, height = 0, wide = NOWHERE, high = NOWHERE;

    for (let i = 0; i < t.length;) {
      if (within(this.titleAt, i) || this.isMark(i)) { i++; continue; }
      const w = wordAt(t, i), start = i;
      if (NOT_FOR_SALE.at(t, i)) gone = true;
      if (!onlyPrints && PRINT.has(w) && !(isPrint && w === 'print')) print = true;
      if (!onlyPrints && ORIGINAL.has(w)) print = false;

      const count = this.count(i, print);
      if (count) {
        print = true;
        const o = current(prints, last => count.edition && last.edition >= 0);
        // "8 left" of an edition of 25 is what can still be sold.
        if (count.edition) o.edition = count.number;
        if (!count.edition || o.stock < 0) o.stock = count.number;
        take(o, i, count.end);
        i = count.end;
        continue;
      }

      const price = this.price(i);
      if (price) {
        if (price.cents > 0) {
          if (!onlyPrints) print = this.printsNext(price.end) ?? print;
          const o = print ? current(prints, last => last.price >= 0) : original;
          if (o.price < 0) { o.price = price.cents; take(o, price.start, price.end); }
        }
        i = price.end;
        continue;
      }

      const a = amountAt(t, i);
      i = a?.end ?? i + 1;
      if (!a?.unit || this.notSize(start) || a.how !== 'upTo' && a.how !== 'around') continue;
      if (a.frame) {
        const said = this.hasUnit(start, a.end), unit = said ? a.unit : unitElsewhere ?? a.unit, size = unit === a.unit ? a.frame : `${number(a.first)} by ${number(a.second)} ${unit}`;
        const across = millimeters(a.first, unit), down = millimeters(a.second, unit);
        if (!sane(across) || !sane(down)) continue;
        if (!said && !unitElsewhere) this.unitAsk ??= size;
        if (!onlyPrints) print = this.printsNext(a.end) ?? print;
        if (print) {
          const o = current(prints, last => last.size !== null);
          Object.assign(o, { width: across, height: down, size });
          take(o, start, a.end);
        }
        if ((!print || onlyPrints) && !width && !height) { width = across; height = down; wide = high = { start, end: a.end }; }
      } else if (!print || onlyPrints) {
        const mm = millimeters(a.first, a.unit);
        if (!sane(mm)) continue;
        if (SQUARE.has(wordAt(t, i)) && !width && !height) { width = height = mm; wide = high = { start, end: ++i }; }
        else if (a.axis === 'width' && !width) { width = mm; wide = { start, end: i }; }
        else if (a.axis === 'height' && !height) { height = mm; high = { start, end: i }; }
      }
    }

    if (width) this.set('width', width, this.said(wide.start, wide.end));
    if (height) this.set('height', height, this.said(high.start, high.end));
    if (!width || !height) this.ask(width ? 'height' : 'width', 'size');
    else if (this.unitAsk) this.missing.push({ field: 'width', question: questions.unit.replace('{size}', this.unitAsk) });

    for (const o of prints) o.label = o.size === null ? 'Print' : `Print, ${o.size}`;
    this.choices(original.price >= 0 && !gone ? [{ ...original, label: 'Original', width, height, stock: 1 }, ...prints] : prints);
  }

  private choices(all: Offer[]): void {
    all.forEach((o, i) => { this.from[`choices.${i}`] = this.said(o.start, o.end); });
    if (all.length) {
      this.set('choices', all.map(({ label, width, height, price, stock, edition }) => ({
        label, ...width > 0 && { width }, ...height > 0 && { height }, ...price >= 0 && { price }, ...stock >= 0 && { stock }, edition: edition < 0 ? null : edition,
      })), this.said(Math.min(...all.map(o => o.start)), Math.max(...all.map(o => o.end))));
    }
    if (!all.length || all.some(o => o.price < 0)) this.ask('choices', 'price');
    if (all.some(o => o.stock < 0)) this.ask('choices', 'stock');
  }

  /** "edition of 25", "25 signed prints", or "8 left" once the text is about prints. */
  private count(i: number, print: boolean): { number: number; edition: boolean; end: number } | null {
    const { t } = this, named = EDITION_OF.at(t, i), edition = !!named, at = named?.end ?? i, n = is(t, at, 'number') ? sumAt(t, at) : null;
    if (!n || n.money || n.unit || n.value % 100 !== 0 || n.value <= 0 || n.value > 1_000_000) return null;
    const { end } = n, count = n.value / 100;
    for (let j = end; j <= end + 1 && is(t, j, 'word'); j++) {
      const copies = COPIES.at(t, j);
      if (copies) return { number: count, edition, end: copies.end };
    }
    const left = print && LEFT.has(wordAt(t, end));
    return edition || left ? { number: count, edition, end: left ? end + 1 : end } : null;
  }

  /** `cents` is 0 when money was named but it isn't a price for this work. */
  private price(i: number): (Span & { cents: number }) | null {
    const { t } = this, said = PRICE.at(t, i);
    let start = i;
    if (said) {
      start = this.isColon(said.end) ? said.end + 1 : said.end;
      const bare = sumAt(t, start);
      if (bare && !bare.money && !bare.unit && !LEX.times.has(wordAt(t, bare.end))) return { cents: this.real(bare.value, i, bare.end), start, end: bare.end };
    }
    const a = amountAt(t, start);
    if (!a || a.unit) return null;
    // "Around $300" and "from $30" are not prices yet, so the price is asked for.
    const exact = a.how === 'upTo' && !LEX.compare.at(t, start);
    return { cents: exact ? this.real(a.first, i, a.end) : 0, start, end: a.end };
  }

  /** What linen, postage or a frame cost is not the price of the work. */
  private real(cents: number, start: number, end: number): number {
    const { t } = this;
    if (cents > 100_000_000) return 0;
    for (let j = start - 1; j >= 0 && j >= start - 4 && !this.isMark(j); j--) if ((NOT_PRICE.at(t, j)?.end ?? Infinity) <= start) return 0;
    for (let j = end; j < end + 3 && is(t, j, 'word'); j++) if (NOT_PRICE.at(t, j)) return 0;
    return cents;
  }

  /** Whether the words right after a price or a size name prints (true) or the work itself (false); null when they say neither. */
  private printsNext(i: number): boolean | null {
    const { t } = this;
    for (let j = i; j < i + 4 && is(t, j, 'word'); j++) {
      const w = wordAt(t, j);
      if (PRINT.has(w)) return true;
      if (ORIGINAL.has(w) || LEX.meaning(t, j)?.value.type === 'kind') return false;
      if (!BETWEEN_PRICE.has(w)) return null;
    }
    return null;
  }

  private notSize(i: number): boolean {
    for (let j = i - 1; j >= 0 && j >= i - 3 && !this.isMark(j); j--) if (NOT_SIZE.has(wordAt(this.t, j))) return true;
    return false;
  }

  private hasUnit(start: number, end: number): boolean {
    for (let j = start; j < end; j++) if (is(this.t, j, 'number') && (LEX.papers.has(wordAt(this.t, j - 1) + wordAt(this.t, j)) || sumAt(this.t, j)?.unit)) return true;
    return false;
  }

  private unitSaid(): string | null {
    for (let j = 0; j < this.t.length; j++) {
      const unit = is(this.t, j, 'number') ? sumAt(this.t, j)?.unit : null;
      if (unit) return unit;
    }
    return null;
  }

  // Feelings, colors and subjects they named.

  private tags(): void {
    const { t } = this, feelings = new Map<string, string>(), colors = new Map<string, string>(), subjects = new Set<string>(), words = new Map<string, string>();
    const keep = (all: Map<string, string>, most: number, value: string, said: string) => { if (all.size < most && !all.has(value)) all.set(value, said); };
    for (let i = 0; i < t.length;) {
      if (!is(t, i, 'word') || within(this.mediumAt, i)) { i++; continue; }
      const start = i;
      while (LEX.shades.has(wordAt(t, i)) && is(t, i + 1, 'word')) i++;
      let hit = LEX.inProse(t, i);
      if (i > start && hit?.value.type !== 'color') { i = start; hit = LEX.inProse(t, i); }
      if (!hit) { i++; continue; }
      const { type, value } = hit.value, said = this.said(start, hit.end);
      if (!LEX.denied(t, start)) {
        if (type === 'feeling' && !within(this.titleAt, i)) keep(feelings, MOST_FEELINGS, value, said);
        if (type === 'color' && !within(this.titleAt, i)) keep(colors, MOST_COLORS, value, said);
        // Their own word for the subject, not ours.
        if (type === 'subject' && subjects.size < MOST_SUBJECTS && !subjects.has(value)) { subjects.add(value); words.set(joined(t, i, hit.end), said); }
      }
      i = hit.end;
    }
    this.list('feelings', feelings);
    this.list('colors', colors);
    this.list('subjects', words);
  }

  private list(field: string, found: Map<string, string>): void {
    const [first] = found.values();
    if (first === undefined) return;
    this.set(field, [...found.keys()], first);
    for (const [value, said] of found) this.from[`${field}.${value}`] = said;
  }

  private isMark(i: number): boolean { return is(this.t, i, 'stop') || is(this.t, i, 'comma'); }
  private isColon(i: number): boolean { return is(this.t, i, 'stop') && this.text.charAt(this.t[i]!.start) === ':'; }
  private saysOriginal(): boolean { return this.t.some(k => ORIGINAL.has(k.word)); }
  private said(start: number, end: number): string { return said(this.text, this.t, start, end); }
  private set(field: string, value: unknown, said: string): void { this.work[field] = value; this.from[field] = said; }
  private ask(field: string, question: keyof typeof questions): void { this.missing.push({ field, question: questions[question] }); }
}
