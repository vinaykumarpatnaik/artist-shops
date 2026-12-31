import * as LEX from './lexicon.ts';
import type { Token } from './words.ts';
import { hundredths, is, number, wordAt } from './words.ts';

export type How = 'below' | 'upTo' | 'above' | 'from' | 'around' | 'between';

/** A price, a price range, a length or a frame size in a buyer's words. */
export interface Amount {
  /** The word after it. */
  end: number;
  how: How;
  /** In hundredths: cents for money, hundredths of `unit` for lengths. `second` is the other end or the other side. */
  first: number; second: number;
  /** Null for money. */
  unit: string | null;
  axis: 'width' | 'height' | 'long' | 'fit';
  /** How to say a frame size, "24 by 36 in" or "A4", or null when it isn't one. */
  frame: string | null;
}
/** One number with what stands right by it. `money` is true when it has a sign or a word like "dollars". */
export interface Sum { value: number; money: boolean; unit: string | null; end: number }

/** "24 x 36" is in inches, but nobody means 90 inches. */
const MOST_INCHES = 72_00;
/** "50 to 100" is a price even with no sign, but "2 to 3" is not. */
const LEAST_BARE_RANGE = 20_00;

export function amountAt(t: Token[], start: number): Amount | null {
  let i = start, how: How | null = null;
  for (let n = 0; n < 2; n++) {
    const said = LEX.compare.at(t, i);
    if (!said) break;
    how = said.value;
    i = said.end;
  }
  const next = t[i + 1];
  // "within a $100 budget"
  if (how && is(t, i, 'word') && next && next.sort !== 'word' && next.sort !== 'stop' && LEX.meanings.has(wordAt(t, i)) && !sumAt(t, i) && sumAt(t, i + 1)) i++;
  const name = wordAt(t, i) + wordAt(t, i + 1), paper = t[i + 1] && t[i]?.end === t[i + 1]?.start ? LEX.papers.get(name) : undefined;
  if (paper) return { end: i + 2, how: how ?? 'upTo', first: paper[0]! * 100, second: paper[1]! * 100, unit: 'mm', axis: 'fit', frame: name.toUpperCase() };
  const a = sumAt(t, i);
  if (!a) return null;
  i = a.end;

  if (!a.money && LEX.times.has(wordAt(t, i))) {
    const b = sumAt(t, i + 1);
    if (b && !b.money) {
      i = b.end;
      const depth = LEX.times.has(wordAt(t, i)) ? sumAt(t, i + 1) : null;
      if (depth) i = depth.end;
      const unit = b.unit ?? a.unit ?? depth?.unit ?? (Math.max(a.value, b.value) > MOST_INCHES ? 'cm' : 'in'), after = LEX.trailing.at(t, i);
      return { end: after?.end ?? i, how: how ?? after?.value ?? 'upTo', first: a.value, second: b.value, unit, axis: 'fit', frame: `${number(a.value)} by ${number(b.value)} ${unit}` };
    }
  }

  const ranged = is(t, i, 'dash') || LEX.rangeWords.has(wordAt(t, i)) && (how === 'between' || !LEX.and.has(wordAt(t, i))), b = ranged ? sumAt(t, i + 1) : null;
  const money = a.money || !!b?.money;
  let unit = b?.unit ?? a.unit, axis: Amount['axis'] = 'long';
  if (b) {
    if (!how && !money && !unit && Math.min(a.value, b.value) < LEAST_BARE_RANGE) return null;
    how = 'between';
    i = b.end;
  }
  if (money) unit = null;
  const side = unit ? LEX.axes.at(t, i) : null;
  if (side) { axis = side.value; i = side.end; }
  if (is(t, i, 'plus')) { how = 'from'; i++; }
  const after = LEX.trailing.at(t, i);
  if (after) { i = after.end; how ??= after.value; }
  // A number alone, or a count like "about 3 prints", is neither a price nor a size.
  if (!unit && !money && (!how || LEX.counted.has(wordAt(t, i)))) return null;
  return { end: i, how: !how || !b && how === 'between' ? 'upTo' : how, first: b ? Math.min(a.value, b.value) : a.value, second: b ? Math.max(a.value, b.value) : 0, unit, axis, frame: null };
}

/** A number in digits or words, with its money sign or its unit. */
export function sumAt(t: Token[], start: number): Sum | null {
  const signed = is(t, start, 'money');
  let i = signed ? start + 1 : start, value: number;
  if (is(t, i, 'number')) value = hundredths(wordAt(t, i++));
  else {
    const said = LEX.numbers.at(t, i);
    if (!said) return null;
    value = said.value * 100;
    i = said.end;
  }
  if (value < 0) return null;
  if (LEX.thousand.has(wordAt(t, i))) { value *= 1000; i++; }
  const named = LEX.moneyWords.has(wordAt(t, i));
  if (signed || named) return { value, money: true, unit: null, end: named ? i + 1 : i };
  if (is(t, i, 'money') && !is(t, i + 1, 'number')) return { value, money: true, unit: null, end: i + 1 };
  if (is(t, i, 'inch')) return { value, money: false, unit: 'in', end: i + 1 };
  if (is(t, i, 'foot')) return { value, money: false, unit: 'ft', end: i + 1 };
  const unit = LEX.units.at(t, i);
  return unit && isUnit(t, i) ? { value, money: false, unit: unit.value, end: unit.end } : { value, money: false, unit: null, end: i };
}

/** "in" is inches when it touches the number or nothing it could belong to follows: "24in", "24 in wide", but not "24 in blue". */
function isUnit(t: Token[], i: number): boolean {
  if (wordAt(t, i) !== 'in' || t[i]?.start === t[i - 1]?.end || !is(t, i + 1, 'word')) return true;
  const next = wordAt(t, i + 1);
  return LEX.times.has(next) || LEX.rangeWords.has(next) || !!LEX.axes.at(t, i + 1) || !!LEX.trailing.at(t, i + 1);
}
