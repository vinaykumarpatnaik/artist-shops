import type { Work } from '../shared/types.ts';

/** Where one work hangs: how many of the wall's 12 columns it has, and how much of that width its picture fills, in percent. */
export interface Place { work: Work; span: number; width: number }

const COLUMNS = 12, MOST = 4;
/** Columns per millimeter at the largest, so a postcard is never blown up to fill a wall it has to itself. */
const NEAREST = COLUMNS / 1000;
/** No picture hangs taller than this, in columns, so a row fits on the screen. */
const TALLEST = 6;
/** A picture whose longest side would be smaller than this, in columns, can't be seen. It goes to the next row. */
const LEAST = 1.3;

/** One row at one scale: two works beside each other differ on the screen exactly as they do in a room. */
function row(works: Work[]): { places: Place[]; seen: boolean } {
  const least = works.length > 2 ? 3 : 4, wide = works.reduce((sum, w) => sum + w.width, 0);
  // Room for each in proportion to its width, but always enough for a title to be read.
  const spans = works.map(w => Math.max(least, Math.floor((w.width / wide) * COLUMNS)));
  for (let over = spans.reduce((a, b) => a + b, 0) - COLUMNS; over !== 0; over += over > 0 ? -1 : 1) {
    const i = spans.indexOf(Math.max(...spans));
    spans[i] = spans[i]! + (over > 0 ? -1 : 1);
  }
  // Nine tenths of the space, so frames never touch.
  const scale = Math.min(NEAREST, ...works.map(w => TALLEST / w.height), ...works.map((w, i) => (spans[i]! * 0.9) / w.width));
  return {
    places: works.map((work, i) => ({ work, span: spans[i]!, width: Math.max(1, Math.round((work.width * scale * 100) / spans[i]!)) })),
    seen: works.every(w => Math.max(w.width, w.height) * scale >= LEAST),
  };
}

/** Hangs works from left to right in the order they came, starting a new row when one more would make something too small. */
export function hang(works: Work[]): Place[] {
  const rows: Work[][] = [];
  for (const work of works) {
    const last = rows.at(-1);
    if (last && last.length < MOST && row([...last, work]).seen) last.push(work); else rows.push([work]);
  }
  // One work left over at the end looks forgotten, so the row above shares.
  const end = rows.at(-1), above = rows.at(-2);
  if (end?.length === 1 && above && above.length > 2 && row([above.at(-1)!, end[0]!]).seen) end.unshift(above.pop()!);
  return rows.flatMap(r => row(r).places);
}
