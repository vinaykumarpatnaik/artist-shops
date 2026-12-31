// Cuts text into words, and compares words. The rules are in contract/SEARCH.md, and services/search has the same ones in Java.

export type Mark = 'word' | 'number' | 'money' | 'dash' | 'plus' | 'inch' | 'foot' | 'comma' | 'stop';
/** One word, number or mark. `word` is folded; a number keeps its digits; it is empty for marks. */
export interface Token { sort: Mark; word: string; start: number; end: number }

// Every repeat is a plain class or has a small limit, so no text can make this slow.
const TOKEN = /[0-9]{1,3}(?:,[0-9]{3}){1,3}(?![0-9])(?:\.[0-9]{1,9})?|[0-9]+(?:\.[0-9]{1,9}|½)?|[\p{L}\p{M}]+(?:'[\p{L}\p{M}]+){0,3}|[$€£&+"'~-]|[,.;:!?()\n]/gu;
const MARKS: Record<string, Mark> = { '$': 'money', '€': 'money', '£': 'money', '-': 'dash', '+': 'plus', '"': 'inch', "'": 'foot', ',': 'comma', '.': 'stop', ';': 'stop', ':': 'stop', '!': 'stop', '?': 'stop', '(': 'stop', ')': 'stop', '\n': 'stop' };
const SPOKEN: Record<string, string> = { '&': 'and', '~': 'around' };
const FROM = '\u2018\u2019\u02BC\u201C\u201D\u2033\u2032\u2010\u2011\u2012\u2013\u2014\u2212\u00D7\u00A0\t\r', TO = '\'\'\'"""\'------x   ';

/** Curly quotes, long dashes and the like become plain ones. One character for one, so places in the text stay the same. */
export const plain = (text: string): string => text.replace(/[\u2018\u2019\u02BC\u201C\u201D\u2033\u2032\u2010-\u2014\u2212\u00D7\u00A0\t\r]/g, c => TO.charAt(FROM.indexOf(c)));

export function split(text: string): Token[] {
  const all: Token[] = [];
  for (const m of plain(text).matchAll(TOKEN)) {
    const raw = m[0], c = raw.charAt(0), start = m.index, end = start + raw.length, mark = MARKS[c];
    if (mark) all.push({ sort: mark, word: '', start, end });
    else if (c >= '0' && c <= '9') all.push({ sort: 'number', word: raw.replaceAll(',', ''), start, end });
    else all.push({ sort: 'word', word: SPOKEN[c] ?? fold(raw), start, end });
  }
  // A dash only says something before a number, and an inch mark or a plus only right after one.
  return all.filter((t, i) => {
    const before = all[i - 1], after = all[i + 1];
    // "the 90's" is not 90 feet.
    if (t.sort === 'foot' && after?.sort === 'word' && after.start === t.end) return false;
    if (t.sort === 'dash') return after?.sort === 'number' || after?.sort === 'money';
    return !(t.sort === 'inch' || t.sort === 'foot' || t.sort === 'plus') || before?.sort === 'number' && before.end === t.start;
  });
}

/** Whether token `i` is there and is of this sort. */
export const is = (t: Token[], i: number, sort: Mark): boolean => t[i]?.sort === sort;
/** The folded word at `i`, or nothing for a mark or past either end. */
export const wordAt = (t: Token[], i: number): string => t[i]?.word ?? '';
/** The text as written, from token `start` up to and without token `end`. */
export const said = (text: string, t: Token[], start: number, end: number): string => text.slice(t[start]?.start, t[end - 1]?.end);
export const joined = (t: Token[], from: number, to: number): string => t.slice(from, to).map(k => k.word).filter(Boolean).join(' ');

/** Lower case, no accents, no apostrophes, no possessive ending. */
export const fold = (word: string): string => plain(word).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/'s$/, '').replaceAll("'", '');

/** Takes a plural ending off. Rough on purpose: both sides of a comparison go through it. */
export function stem(word: string): string {
  const n = word.length;
  if (n > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (n > 4 && /(?:ss|sh|ch|x|z)es$/.test(word)) return word.slice(0, -2);
  return n > 3 && /[^sui]s$/.test(word) ? word.slice(0, -1) : word;
}

/** How many slips apart two words are (a letter added, missing or changed, or two swapped), or 9 when more than `most`. */
export function slips(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return 9;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const now = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(last[j]! + 1, now[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      now.push(d);
    }
    before = last;
    last = now;
  }
  const all = last[b.length]!;
  return all <= most ? all : 9;
}

/** Whether `other` has every letter of `word`: a letter left out or two swapped, the commonest slips. */
export function keepsLetters(word: string, other: string): boolean {
  const left = other.split('');
  return word.split('').every(c => {
    const at = left.indexOf(c);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  });
}

/** "a", "a and b", "a, b, and c". */
export const list = (parts: string[]): string => parts.length < 3 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
/** First letter a to z made a capital. Other letters stay. */
export const capital = (t: string): string => t.replace(/^[a-z]/, c => c.toUpperCase());
/** First letter made small, unless the next is a capital too, as in "MDF board". */
export const small = (t: string): string => t.replace(/^[A-Z](?![A-Z])/, c => c.toLowerCase());
/** Cuts without splitting a character that takes two places. */
export const cut = (t: string, most: number): string => t.length <= most ? t : t.slice(0, most).replace(/[\uD800-\uDBFF]$/, '');

/** Whole division. Numbers here are never below zero. */
export const over = (n: number, by: number): number => Math.floor(n / by);

/** The number in hundredths, or -1 when it is too long to be a price or a size. */
export function hundredths(digits: string): number {
  const [whole = '', part = ''] = digits.replace('½', '.50').split('.');
  return whole.length > 8 ? -1 : Number(whole) * 100 + Number((part + '00').slice(0, 2));
}

export function millimeters(hundredths: number, unit: string): number {
  if (unit === 'cm') return over(hundredths + 5, 10);
  if (unit === 'mm') return over(hundredths + 50, 100);
  // Thousands apart from the rest, so "99999999k feet" stays exact too.
  const by = unit === 'ft' ? 3048 : 254;
  return over(hundredths, 1000) * by + over(hundredths % 1000 * by + 500, 1000);
}

export function number(hundredths: number): string {
  const rest = hundredths % 100;
  return over(hundredths, 100) + (rest === 0 ? '' : rest % 10 === 0 ? `.${rest / 10}` : `.${String(rest).padStart(2, '0')}`);
}
