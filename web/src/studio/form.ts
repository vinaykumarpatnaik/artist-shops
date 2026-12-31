import type { Choice, Color, Feeling, Kind, Settings, Work } from '../shared/types.ts';
import { readInches, readPrice, readWhole, writeInches, writePrice } from './staff/read.ts';

/** What is typed in the form, still as text. It becomes a work only when it is saved. */
export interface Form {
  title: string; kind: Kind | ''; medium: string; year: string; words: string; alt: string; wide: string; tall: string;
  feelings: Feeling[]; colors: Color[]; subjects: string; image: string; choices: FormChoice[];
}
/** `sku` is empty until the choice has been saved once. `key` only keeps rows apart on the page. An empty size means the size of the piece. */
export interface FormChoice { key: string; sku: string; label: string; wide: string; tall: string; price: string; stock: string; edition: string }
export type WorkFields = Omit<Work, 'id' | 'artistId' | 'artistName' | 'state' | 'publishedAt' | 'version'>;
type Shop = Pick<Settings, 'currency' | 'locale'>;

const FIRST = 'Original';
let made = 0;
export const emptyChoice = (more: Partial<FormChoice> = {}): FormChoice => ({ key: `new-${++made}`, sku: '', label: '', wide: '', tall: '', price: '', stock: '1', edition: '', ...more });
const untouched = (c: FormChoice) => !c.sku && ['', FIRST].includes(c.label.trim()) && !c.wide.trim() && !c.tall.trim() && !c.price.trim() && !c.edition.trim();
const text = (n: number | null | undefined, write: (n: number) => string = String) => (n ? write(n) : '');

export function toForm(w: Partial<Work>, shop: Shop): Form {
  const choices = (w.choices ?? []).map((c: Partial<Choice>) => {
    const same = c.width === w.width && c.height === w.height;
    return emptyChoice({
      ...(c.sku ? { key: c.sku, sku: c.sku } : {}), label: c.label ?? '', wide: same ? '' : text(c.width, writeInches), tall: same ? '' : text(c.height, writeInches),
      price: text(c.price, n => writePrice(n, shop.currency)), stock: String(c.stock ?? 1), edition: text(c.edition),
    });
  });
  return {
    title: w.title ?? '', kind: w.kind ?? '', medium: w.medium ?? '', year: text(w.year), words: w.words ?? '', alt: w.alt ?? '', wide: text(w.width, writeInches), tall: text(w.height, writeInches),
    feelings: w.feelings ?? [], colors: w.colors ?? [], subjects: (w.subjects ?? []).join(', '), image: w.image ?? '', choices: choices.length ? choices : [emptyChoice({ label: FIRST })],
  };
}

/**
 * Reads the form. Anything unclear is a problem beside its field, never a guess.
 * `rows` says which row of the form each sent choice came from, because empty rows are left out.
 */
export function fromForm(f: Form, shop: Shop): { fields: WorkFields; problems: Record<string, string>; rows: number[] } {
  const problems: Record<string, string> = {}, size = 'Give the width and height in inches, such as 12 or 12.5.';
  const read = <T,>(value: T | null, field: string, message: string, otherwise: T) => { if (value === null) problems[field] = message; return value ?? otherwise; };
  const rows = f.choices.flatMap((c, i) => (untouched(c) ? [] : [i])), sized = f.wide.trim() || f.tall.trim();
  const wide = sized ? readInches(f.wide) : 0, tall = sized ? readInches(f.tall) : 0;
  if (wide === null || tall === null || (rows.length && !sized)) problems.size = size;
  if (!f.title.trim()) problems.title = 'Give it a title. You can change it later.';
  if (!f.kind) problems.kind = 'Choose what kind of work it is.';
  const choices = rows.map((row): Choice => {
    const c = f.choices[row]!, at = `choices.${row}`, own = c.wide.trim() || c.tall.trim();
    const width = own ? readInches(c.wide) : wide, height = own ? readInches(c.tall) : tall;
    if (own && (width === null || height === null)) problems[`${at}.size`] = size;
    if (!c.label.trim()) problems[`${at}.label`] = 'Give it a name, such as Original or Small print.';
    return {
      sku: c.sku, label: c.label.trim(), width: width ?? 0, height: height ?? 0,
      price: read(readPrice(c.price, shop.currency, shop.locale) || null, `${at}.price`, 'Write the price like 120 or 120.50.', 0),
      stock: read(readWhole(c.stock), `${at}.stock`, 'Write how many you have as a whole number.', 0),
      edition: c.edition.trim() ? read(readWhole(c.edition) || null, `${at}.edition`, 'Write how many will ever be made, or leave it empty.', 0) : null,
    };
  });
  return {
    problems, rows,
    fields: {
      title: f.title.trim(), kind: f.kind || 'painting', medium: f.medium.trim(), year: read(f.year.trim() ? readWhole(f.year) : new Date().getFullYear(), 'year', 'Write the year with four digits.', 0),
      words: f.words.trim(), alt: f.alt.trim(), image: f.image, width: wide ?? 0, height: tall ?? 0, feelings: f.feelings, colors: f.colors,
      subjects: [...new Set(f.subjects.split(',').map(s => s.trim()).filter(Boolean))], choices,
    },
  };
}

/** The service names a field "choices.0.width" or "price". This is its place on the page. */
export function placeOf(field: string, rows: number[] = []) {
  const [first = field, row, part] = field.replace(/\[(\d+)\]/g, '.$1').split('.');
  const size = (n: string) => (n === 'width' || n === 'height' ? 'size' : n);
  if (first === 'choices') return row && part ? `choices.${rows[Number(row)] ?? row}.${size(part)}` : 'choices';
  return ['price', 'stock', 'edition', 'label'].includes(first) ? `choices.0.${first}` : size(first);
}

/** Whether the place still has nothing in it, so its question still needs an answer. */
export function isEmpty(f: Form, place: string, photo: boolean) {
  const [first, row, part] = place.split('.');
  if (first === 'image') return !f.image && !photo;
  if (first === 'size') return !f.wide.trim() || !f.tall.trim();
  if (first === 'choices') return part ? !String(f.choices[Number(row)]?.[part as keyof FormChoice] ?? '').trim() : f.choices.every(untouched);
  const value = f[first as keyof Form];
  return typeof value === 'string' ? !value.trim() : value !== undefined && !value.length;
}
