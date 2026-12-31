import type { Work } from '../../shared/types.ts';
import * as LEX from './lexicon.ts';
import type { Token } from './words.ts';
import { is, joined, keepsLetters, plain, slips, split, stem, wordAt } from './words.ts';

/** One work with its words already sorted out, so a search only has to compare. */
export class Shelf {
  readonly work: Work;
  readonly feelings: Set<string>;
  readonly colors: Set<string>;
  /** Subject key to the artist's own word for it: `sea` to "waves". */
  readonly subjects = new Map<string, string>();
  readonly titled: Set<string>;
  readonly madeWith: Set<string>;
  /** Keys found in the artist's words, with the number of the word where each was found first. Feelings are `feeling:calm`. */
  readonly wrote = new Map<string, number>();
  /** The whole title as folded words, for a buyer who types it. */
  readonly title: string;
  readonly inStock: boolean;

  constructor(work: Work) {
    this.work = work;
    this.feelings = new Set(work.feelings);
    this.colors = new Set(work.colors);
    for (const subject of work.subjects) for (const key of keys(split(subject))) if (!this.subjects.has(key)) this.subjects.set(key, subject);
    const name = split(work.title);
    this.title = joined(name, 0, name.length);
    this.titled = keys(name);
    this.madeWith = keys(split(work.medium));
    this.readWords(split(work.words));
    this.inStock = work.choices.some(c => c.stock > 0);
  }

  private readWords(t: Token[]): void {
    for (let i = 0; i < t.length;) {
      if (!is(t, i, 'word')) { i++; continue; }
      const hit = LEX.inProse(t, i), { type, value } = hit?.value ?? {};
      const key = !hit ? LEX.meaning(t, i) ? null : stem(wordAt(t, i)) : type === 'feeling' ? `feeling:${value}` : type === 'color' ? null : value;
      if (key != null && !LEX.denied(t, i) && !this.wrote.has(key)) this.wrote.set(key, i);
      i = hit?.end ?? i + 1;
    }
  }

  /** Up to eight of the artist's words around word `at`, exactly as written and within one sentence. */
  quote(at: number): string {
    const text = this.work.words, flat = plain(text), t = split(text);
    let from = at, to = at + 1;
    while (from > 0 && joins(flat, t, from - 1)) from--;
    while (to < t.length && joins(flat, t, to - 1)) to++;
    // Commas don't end a quote and don't count as words.
    const words = t.slice(from, to).filter(k => k.sort !== 'comma'), n = words.length, here = words.indexOf(t[at]!);
    const first = n <= 8 ? 0 : here >= n - 8 ? n - 8 : Math.max(0, here - 3);
    let last = Math.min(n, first + 8) - 1;
    if (last < n - 1) while (last > here && LEX.notAtEnd.has(wordAt(words, last))) last--;
    return text.slice(words[first]?.start, words[last]?.end);
  }
}

/** Known subjects and techniques, and words with no other meaning as they are. */
function keys(t: Token[]): Set<string> {
  const found = new Set<string>();
  for (let i = 0; i < t.length;) {
    if (!is(t, i, 'word')) { i++; continue; }
    const hit = LEX.meaning(t, i);
    if (!hit) found.add(stem(wordAt(t, i)));
    else if (hit.value.type === 'subject' || hit.value.type === 'technique') found.add(hit.value.value);
    i = hit?.end ?? i + 1;
  }
  return found;
}

const quotable = (k: Token | undefined): k is Token => k?.sort === 'comma' || k?.sort === 'number' || k?.sort === 'word';
/** Whether word `i` and the next belong to one quote: words, numbers and commas with only spaces between. */
function joins(flat: string, t: Token[], i: number): boolean {
  const one = t[i], next = t[i + 1];
  return quotable(one) && quotable(next) && /^ *$/.test(flat.slice(one.end, next.start));
}

const wordsOf = (text: string) => split(text).map(k => k.word).filter(Boolean);
function put<V>(lists: Map<string, V[]>, key: string, value: V): void {
  const list = lists.get(key);
  if (list) list.push(value); else lists.set(key, [value]);
}

interface Name { words: string[]; value: string }
interface Guess { word: string; slips: number; keeps: boolean; use: number }

/** All the works on sale, with everything the reader needs to know about them: which words mean something here. */
export class Shop {
  readonly shelves: Shelf[];
  readonly artists = new Map<string, string>();
  /** Each title as an artist wrote it, by its folded words. */
  readonly titleAs = new Map<string, string>();
  private readonly keys = new Set<string>();
  private readonly feelings = new Set<string>();
  private readonly colors = new Set<string>();
  private readonly mediums = new Set<string>();
  private readonly words = new Set<string>();
  /** Artist names and titles by their first word. A title keeps its words, a name its artist. */
  private readonly names = new Map<string, Name[]>();
  private readonly titles = new Map<string, Name[]>();
  private readonly nameWords = new Map<string, string[]>();
  private readonly spellings = new Map<string, Set<string>>();

  constructor(works: Work[]) {
    this.shelves = works.map(w => new Shelf(w));
    for (const s of this.shelves) {
      const { title, subjects, medium, artistId, artistName } = s.work;
      for (const f of s.feelings) this.feelings.add(f);
      for (const c of s.colors) this.colors.add(c);
      for (const m of s.madeWith) this.mediums.add(m);
      for (const from of [s.subjects.keys(), s.titled, s.madeWith, s.wrote.keys()]) for (const key of from) this.keys.add(key);
      const titled = wordsOf(title);
      if (titled[0] !== undefined && !this.titleAs.has(s.title)) {
        this.titleAs.set(s.title, title);
        put(this.titles, titled[0], { words: titled, value: s.title });
      }
      for (const word of [...titled, ...subjects.flatMap(wordsOf), ...wordsOf(medium)]) this.learn(word);
      if (this.artists.has(artistId)) continue;
      this.artists.set(artistId, artistName);
      const name = wordsOf(artistName);
      if (name[0] !== undefined) put(this.names, name[0], { words: name, value: artistId });
      for (const word of new Set(name)) { put(this.nameWords, word, artistId); this.learn(word); }
    }
    for (const ids of this.nameWords.values()) ids.sort();
  }

  private learn(word: string): void {
    this.words.add(word);
    if (word.length < 4 || LEX.knows(word)) return;
    const same = this.spellings.get(word.charAt(0));
    if (same) same.add(word); else this.spellings.set(word.charAt(0), new Set([word]));
  }

  /** Whether any work here could meet it. What nothing meets is left out of the search instead of emptying it. */
  has(type: LEX.Type, value: string): boolean {
    if (type === 'feeling') return this.feelings.has(value) || this.keys.has(`feeling:${value}`);
    if (type === 'color') return this.colors.has(value);
    if (type === 'technique') return this.mediums.has(value);
    return this.keys.has(value) || !!LEX.wider.get(value)?.some(k => this.keys.has(k));
  }

  /** The longest title that starts here: two words or more, or the whole search. Null when there is none. */
  title(t: Token[], at: number): LEX.Hit<string> | null {
    let best: LEX.Hit<string> | null = null;
    for (const { words, value } of this.titles.get(wordAt(t, at)) ?? []) {
      const end = endOf(words, t, at);
      if (end < 0 || best && end <= best.end) continue;
      const whole = at === 0 && end === t.length, says = () => words.some(word => LEX.meanings.at([{ sort: 'word', word, start: 0, end: 0 }], 0)?.value.type !== 'filler');
      if (whole || words.length > 1 && says()) best = { value, end };
    }
    return best;
  }

  /** The artists a name could mean: a full name anywhere, or part of one when the word means nothing else or follows "by". */
  artist(t: Token[], at: number): LEX.Hit<string[]> | null {
    const word = wordAt(t, at);
    let full: string[] = [], fullEnd = at;
    for (const { words, value } of this.names.get(word) ?? []) {
      const end = endOf(words, t, at);
      if (end < fullEnd) continue;
      full = end === fullEnd ? [...full, value].sort() : [value];
      fullEnd = end;
    }
    if (full.length) return { value: full, end: fullEnd };
    const some = this.nameWords.get(word);
    if (!some || !LEX.nameCues.has(wordAt(t, at - 1)) && LEX.knows(word)) return null;
    let left: string[] = some, end = at + 1;
    for (; end < t.length; end++) {
      const next = this.nameWords.get(wordAt(t, end)), both = left.filter(id => next?.includes(id));
      if (both.length === 0) break;
      left = both;
    }
    return { value: left, end };
  }

  /**
   * Puts one slip of the keys right, or two in a word of eight letters or more. Words we know stay as they are.
   * The first letter must be right, or swapped with the second. In a four-letter word a changed letter is not a slip: "wife" is not "wide".
   */
  spelled(word: string): string {
    const n = word.length;
    if (n < 4 || n > 24 || LEX.knows(word) || this.words.has(word) || this.keys.has(stem(word))) return word;
    let best: Guess | null = null, most = n >= 8 ? 2 : 1;
    const consider = (other: string, use: number) => {
      const n = slip(word, other, most);
      if (n === 9) return;
      const guess = { word: other, slips: n, keeps: keepsLetters(word, other), use };
      if (!best || closer(guess, best) < 0) best = guess;
      most = n;
    };
    for (const first of new Set([word.charAt(0), word.charAt(1)])) {
      for (const [other, use] of LEX.spellings.get(first) ?? []) consider(other, use);
      for (const other of this.spellings.get(first) ?? []) consider(other, 1);
    }
    return (best as Guess | null)?.word ?? word;
  }
}

/** Where the words end when they all follow one another here, passing over commas; -1 when they don't. */
function endOf(words: string[], t: Token[], at: number): number {
  let i = at;
  for (const [w, word] of words.entries()) {
    while (w > 0 && is(t, i, 'comma')) i++;
    if (t[i]?.word !== word) return -1;
    i++;
  }
  return i;
}

/** Fewest slips, then no typed letter lost, then the more useful word, then code units. */
const closer = (a: Guess, b: Guess) => a.slips - b.slips || Number(b.keeps) - Number(a.keeps) || a.use - b.use || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0);

function slip(word: string, other: string, most: number): number {
  if (word[0] !== other[0] && (word[0] !== other[1] || word[1] !== other[0])) return 9;
  const n = slips(word, other, most);
  if (word.length !== 4 || other.length !== 4 || n !== 1) return n;
  return word.split('').filter((c, i) => c !== other[i]).length === 1 ? 9 : n;
}
