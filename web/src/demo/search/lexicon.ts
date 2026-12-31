import data from '../../../../contract/lexicon.json' with { type: 'json' };
import type { Token } from './words.ts';
import { over, small, stem, wordAt } from './words.ts';

// The words we know. All word data lives in contract/lexicon.json and none in the code.

export type Type = 'feeling' | 'color' | 'kind' | 'technique' | 'size' | 'shape' | 'place' | 'subject' | 'artist' | 'cheap' | 'negation' | 'hedge' | 'filler';
export interface Meaning { type: Type; value: string }
export interface Place { say: string; feeling: string }
export interface Hit<T> { value: T; end: number }

/** Finds the longest known phrase that starts at a word: as written first, then without plural endings. */
export class Phrases<T> {
  readonly exact = new Map<string, T>();
  private readonly stems = new Map<string, T>();
  private longest = 1;

  /** The first meaning given to a phrase stays. */
  add(phrase: string, value: T): void {
    const words = phrase.split(' '), stems = words.map(stem).join(' ');
    this.longest = Math.max(this.longest, words.length);
    if (!this.exact.has(phrase)) this.exact.set(phrase, value);
    if (!this.stems.has(stems)) this.stems.set(stems, value);
  }

  addAll(phrases: string[], value: T): this {
    for (const p of phrases) this.add(p, value);
    return this;
  }

  at(t: Token[], start: number): Hit<T> | null {
    let hit: Hit<T> | null = null, key = '', stems = '';
    for (let end = start; end < start + this.longest; end++) {
      const k = t[end];
      if (k?.sort !== 'word') break;
      const gap = end > start ? ' ' : '';
      key += gap + k.word;
      stems += gap + stem(k.word);
      const value = this.exact.get(key) ?? this.stems.get(stems);
      if (value !== undefined) hit = { value, end: end + 1 };
    }
    return hit;
  }

  has(word: string): boolean { return this.exact.has(word) || this.stems.has(stem(word)); }
}

const each = <K extends string, V>(object: Record<K, V>) => Object.entries(object) as [K, V][];
/** Phrases that mean the name of the list they are in. */
export function named<K extends string>(lists: Record<K, string[]>): Phrases<K> {
  const all = new Phrases<K>();
  for (const [key, phrases] of each(lists)) all.addAll(phrases, key);
  return all;
}
const field = <V, T>(object: Record<string, V>, get: (v: V) => T) => new Map(each(object).map(([key, v]) => [key, get(v)]));

export const meanings = new Phrases<Meaning>();
/** What counts in an artist's own words: feelings, subjects, techniques and colors, without words that often mean something else. */
const prose = new Phrases<Meaning>();
/** Single words a slip of the keys can be put right to, by first letter. The number says how useful the word is: 0 has a meaning, 2 is a filler. */
export const spellings = new Map<string, Map<string, number>>();
/** Every word that is part of any phrase, so it is never taken for a slip. */
const known = new Set<string>();

function remember(phrase: string, use: number): void {
  for (const word of phrase.split(' ')) {
    known.add(word);
    if (word.length < 4) continue;
    const same = spellings.get(word.charAt(0)) ?? new Map<string, number>();
    spellings.set(word.charAt(0), same.set(word, Math.min(use, same.get(word) ?? use)));
  }
}
function learn(phrases: string[], type: Type, value = ''): void {
  meanings.addAll(phrases, { type, value });
  for (const p of phrases) remember(p, type === 'filler' ? 2 : 0);
}

// When two entries share a phrase the first stays, so the order here matters.
for (const [key, v] of each(data.feelings)) { learn(v.words, 'feeling', key); prose.addAll(v.prose, { type: 'feeling', value: key }); }
for (const [key, v] of each(data.colors)) learn(v.words, 'color', key);
for (const [key, v] of each(data.kinds)) learn(v.words, 'kind', key);
for (const [key, v] of each(data.techniques)) learn(v.words, 'technique', key);
for (const [key, v] of each(data.sizes)) learn(v.words, 'size', key);
for (const [key, v] of each(data.shapes)) learn(v.words, 'shape', key);
data.places.forEach((v, i) => learn(v.words, 'place', String(i)));
for (const [key, words] of each(data.subjects)) learn(words, 'subject', key);
for (const [key, v] of each(data.wider)) learn(v.words, 'subject', key);
learn(data.money.cheap.words, 'cheap');
learn(data.negations, 'negation');
learn(data.hedges, 'hedge');
// Artists use the same words for subjects, techniques and colors.
for (const [phrase, m] of meanings.exact) if (m.type === 'subject' || m.type === 'technique' || m.type === 'color') prose.add(phrase, m);
learn(data.fillers, 'filler');
// Without a number, "under", "dollars" or "inches" say nothing we can use.
for (const lists of [data.compare, data.trailing, data.units, data.axes]) for (const words of Object.values(lists)) learn(words, 'filler');
learn(data.money.words, 'filler');
learn(data.times, 'filler');
for (const word of data.realWords) known.add(word);
for (const words of Object.keys(data.numbers)) remember(words, 1);

export const compare = named(data.compare), trailing = named(data.trailing), units = named(data.units), axes = named(data.axes);
export const numbers = new Phrases<number>();
for (const [words, value] of each(data.numbers)) numbers.add(words, value);
/** Paper sizes by name, width and height in millimeters. */
export const papers = new Map<string, number[]>(each(data.papers));

export const feelings = field(data.feelings, v => v.label), colors = field(data.colors, v => v.label), kinds = field(data.kinds, v => v.label), sizes = field(data.sizes, v => v.label), shapes = field(data.shapes, v => v.label);
export const kindSay = field(data.kinds, v => v.say), techniques = field(data.techniques, v => v.kind), subjectSay = field(data.subjectSay, v => v), wider = field(data.wider, v => v.holds);
export const places: Place[] = data.places, cheapUpTo = data.money.cheap.upTo, listing = data.listing, questions = data.questions;

export const or = new Set(data.or), and = new Set(data.and), shades = new Set(data.shades), negationEnds = new Set(data.negationEnds), counted = new Set(data.counted), moneyWords = new Set(data.money.words),
  thousand = new Set(data.money.thousand), nameCues = new Set(data.nameCues), rangeWords = new Set(data.rangeWords), times = new Set(data.times), notAtEnd = new Set(data.notAtEnd), roomMoods = new Set(data.roomMoods), rooms = new Set(data.rooms);
const realWords = new Set(data.realWords), notInProse = new Set(data.notInProse), proseNegations = new Set(data.proseNegations), the = new Set(data.articles.the), a = new Set(data.articles.a);

/** What a buyer's phrase means, or null. A real word of its own, like "wood", is not read as another one, like "woods". */
export function meaning(t: Token[], at: number): Hit<Meaning> | null {
  const hit = meanings.at(t, at), word = wordAt(t, at);
  return hit?.end === at + 1 && realWords.has(word) && !meanings.exact.has(word) ? null : hit;
}

/** The same for a phrase in an artist's own words, leaving out words that often mean something else, like "rose" or "fall". */
export function inProse(t: Token[], at: number): Hit<Meaning> | null {
  const hit = prose.at(t, at), word = wordAt(t, at);
  return hit?.end === at + 1 && (notInProse.has(word) || realWords.has(word) && !prose.exact.has(word)) ? null : hit;
}

/** True when an artist said the opposite, as in "never calm": one of the three words before, in the same sentence. */
export function denied(t: Token[], at: number): boolean {
  for (let i = at - 1; i >= 0 && i >= at - 3 && t[i]?.sort !== 'stop'; i--) if (proseNegations.has(wordAt(t, i))) return true;
  return false;
}

export const knows = (word: string): boolean => known.has(word) || known.has(stem(word)) || meanings.has(word);

export function size(width: number, height: number): 'small' | 'medium' | 'large' {
  const longest = Math.max(width, height);
  return longest <= data.sizes.small.upTo ? 'small' : longest <= data.sizes.medium.upTo ? 'medium' : 'large';
}

/** "the sea", "a fox", or the words as they are. */
export function withArticle(words: string): string {
  const t = small(words);
  return the.has(t) ? `the ${t}` : a.has(t) ? `${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}` : t;
}

export function money(cents: number): string {
  const rest = cents % 100;
  return data.money.sign + String(over(cents, 100)).replace(/\B(?=(?:\d{3})+$)/g, ',') + (rest === 0 ? '' : `.${String(rest).padStart(2, '0')}`);
}
