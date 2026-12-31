/** An expected no, with the same codes and words as the services. Anything else that is thrown is a bug. */
export class Refusal extends Error {
  readonly status: number; readonly code: string; readonly extra: object;
  constructor(status: number, code: string, message: string, extra: object = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
export const missing = (what: string) => new Refusal(404, 'not_found', `${what} was not found.`);
export const bad = (message: string) => new Refusal(422, 'check_request', message);
export const conflict = (code: string, message: string) => new Refusal(409, code, message);
export const forbidden = () => new Refusal(403, 'not_yours', "You can't open this with the account you signed in with.");
export const unreadable = () => bad('The request was not in the expected form.');

// What a page sent, read strictly: a value of the wrong type is a mistake to report, not one to guess about.
export type Given = Record<string, unknown>;
export function text(v: unknown): string | null { if (v === undefined || v === null) return null; if (typeof v !== 'string') throw unreadable(); return v; }
export function whole(v: unknown): number | null { if (v === undefined || v === null) return null; if (!Number.isSafeInteger(v)) throw unreadable(); return v as number; }
export function flag(v: unknown): boolean | null { if (v === undefined || v === null) return null; if (typeof v !== 'boolean') throw unreadable(); return v; }
export function list(v: unknown): unknown[] | null { if (v === undefined || v === null) return null; if (!Array.isArray(v)) throw unreadable(); return v; }
export function part(v: unknown): Given | null { if (v === undefined || v === null) return null; if (typeof v !== 'object' || Array.isArray(v)) throw unreadable(); return v as Given; }

/** Control, invisible and direction-changing characters, which can hide or reorder text. */
const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
const cut = (t: string, most: number) => { const letters = [...t]; return letters.length <= most ? t : letters.slice(0, most).join('').trim(); };
export const line = (v: unknown, most = Infinity) => cut((text(v) ?? '').normalize('NFC').replace(/[\r\n\t]+/g, ' ').replace(HIDDEN, '').replace(/ {2,}/g, ' ').trim(), most);
export const block = (v: unknown, most = Infinity) => cut((text(v) ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(HIDDEN, '').replace(/\n{3,}/g, '\n\n').trim(), most);
export const isEmail = (t: string) => t.length <= 254 && /^[^\s@<>"',;:\\()[\]]{1,64}@[^\s@<>"',;:\\()[\]]+\.[^\s@<>"',;:\\()[\].]{2,}$/.test(t);

/** Collects everything wrong with a form, so people can fix it in one go. */
export class Check {
  readonly #wrong: Record<string, string> = {};
  need(ok: boolean, field: string, message: string) { if (!ok) this.#wrong[field] ??= message; }
  line(field: string, v: unknown, most: number) { return this.#within(field, line(v), most); }
  block(field: string, v: unknown, most: number) { return this.#within(field, block(v), most); }
  number(field: string, v: number | null, min: number, max: number, message: string) { this.need(v !== null && v >= min && v <= max, field, message); return v ?? 0; }
  someOf<T extends string>(field: string, v: unknown, allowed: Record<T, unknown>, message: string): T[] {
    const all = (list(v) ?? []).map(text);
    this.need(all.every(x => x !== null && Object.hasOwn(allowed, x)), field, message);
    return [...new Set(all.filter(x => x !== null))] as T[];
  }
  done() { if (Object.keys(this.#wrong).length) throw new Refusal(422, 'check_fields', 'Some details need fixing.', { fields: this.#wrong }); }
  #within(field: string, t: string, most: number) { const n = [...t].length; this.need(n <= most, field, `Keep this to ${most} characters. It has ${n} now.`); return t; }
}
