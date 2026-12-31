import { readMoney } from '../../shared/money.ts';

const digits = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;

/** Reads "$1,200" the way people write it. Null for anything unclear, never a guess. */
export function readPrice(text: string, currency: string, locale: string) {
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency }).formatToParts(1_234_567);
  const sign = parts.find(p => p.type === 'currency')?.value, group = parts.find(p => p.type === 'group')?.value;
  let t = text.trim();
  if (sign && t.startsWith(sign)) t = t.slice(sign.length);
  // A comma only counts as a thousands mark when it sits where one belongs.
  if (group === ',' && /^\s*\d{1,3}(,\d{3})+(\.\d*)?\s*$/.test(t)) t = t.replaceAll(',', '');
  return readMoney(t, currency);
}
/** The amount as a person would type it: 120 or 12.50. */
export function writePrice(amount: number, currency: string) { const d = digits(currency), unit = 10 ** d; return amount % unit ? (amount / unit).toFixed(d) : String(amount / unit); }

const PARTS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };
/** Reads "12", "12.5", "12½" or "12 1/2" inches and gives millimetres. */
export function readInches(text: string) {
  const m = /^\s*(\d{1,3}(?:\.\d{1,3})?)?\s*(?:([¼½¾])|([1-9]\d?)\/([1-9]\d?))?\s*(?:"|”|in|inch|inches)?\s*$/i.exec(text);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  const mm = Math.round((Number(m[1] ?? 0) + (m[2] ? PARTS[m[2]]! : m[3] ? Number(m[3]) / Number(m[4]) : 0)) * 25.4);
  return mm > 0 ? mm : null;
}
/** The shortest number of inches that reads back as the same millimetres, so saving without a change changes nothing. */
export function writeInches(mm: number) {
  for (const step of [1, 2, 4, 8, 10]) { const inches = Math.round((mm / 25.4) * step) / step; if (Math.round(inches * 25.4) === mm) return String(inches); }
  return String(Math.round((mm / 25.4) * 100) / 100);
}
export function readWhole(text: string) { return /^\s*\d{1,6}\s*$/.test(text) ? Number(text) : null; }
