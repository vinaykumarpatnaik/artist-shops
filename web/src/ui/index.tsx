import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import type { ApiError } from '../shared/api.ts';
import type { Loaded } from '../shared/side.tsx';

/** Every control in the three sides comes from this file, so each one is accessible in one place. */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'quiet' | 'plain'; busy?: boolean };
/** While `busy` it keeps its words and its place, and ignores more presses. */
export function Button({ look = 'main', busy = false, className = '', onClick, children, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={`button ${look} ${className}`} aria-disabled={busy || undefined} onClick={e => { if (busy) e.preventDefault(); else onClick?.(e); }} {...rest}>{children}</button>;
}

interface FieldProps { label: string; hint?: string; problem?: string | undefined; optional?: boolean }
function Around({ label, hint, problem, optional, id, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{optional && <span className="soft"> (optional)</span>}</label>
      {hint && <p className="soft" id={`${id}-hint`}>{hint}</p>}
      {children}
      {problem && <p className="wrong" id={`${id}-wrong`}>{problem}</p>}
    </div>
  );
}
const about = (id: string, hint?: string, problem?: string) => ({ id, 'aria-invalid': problem ? true : undefined, 'aria-describedby': [hint && `${id}-hint`, problem && `${id}-wrong`].filter(Boolean).join(' ') || undefined });

export function Field({ label, hint, problem, optional, ...rest }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <Around {...{ label, hint, problem, optional, id } as FieldProps & { id: string }}><input {...about(id, hint, problem)} {...rest} /></Around>;
}
export function Area({ label, hint, problem, optional, ...rest }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <Around {...{ label, hint, problem, optional, id } as FieldProps & { id: string }}><textarea rows={5} {...about(id, hint, problem)} {...rest} /></Around>;
}
export function Select({ label, hint, problem, optional, options, ...rest }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & { options: [value: string, name: string][] }) {
  const id = useId();
  return <Around {...{ label, hint, problem, optional, id } as FieldProps & { id: string }}><select {...about(id, hint, problem)} {...rest}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></Around>;
}

/** Pick one or several by pressing. Real radio buttons or checkboxes underneath, so arrow keys and screen readers work. */
export function Pick<T extends string>({ label, options, value, onChange, several, hideLabel }: { label: string; options: [T, ReactNode][]; value: T[]; onChange(next: T[]): void; several?: boolean; hideLabel?: boolean }) {
  const name = useId();
  return (
    <fieldset className="pick">
      <legend className={hideLabel ? 'unseen' : undefined}>{label}</legend>
      {options.map(([v, text]) => {
        const on = value.includes(v);
        return <label key={v} className={on ? 'on' : undefined}><input type={several ? 'checkbox' : 'radio'} name={name} checked={on} onChange={() => onChange(several ? (on ? value.filter(x => x !== v) : [...value, v]) : [v])} /><span>{text}</span></label>;
      })}
    </fieldset>
  );
}

/** How many, from `min` to `most`. */
export function Count({ label, value, min = 1, most, onChange }: { label: string; value: number; min?: number; most: number; onChange(n: number): void }) {
  return (
    <div className="count" role="group" aria-label={label}>
      <button type="button" aria-label="One fewer" disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label="One more" disabled={value >= most} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export const Pill = ({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'quiet' | 'warn' }) => <span className={`pill ${tone}`}>{children}</span>;

/** A gallery's round "sold" sticker. The words are always there for people who can't see the dot. */
export const SoldDot = ({ children = 'Sold' }: { children?: ReactNode }) => <span className="sold"><i aria-hidden="true" />{children}</span>;

/** Ruled rows: a small label on the left, the fact on the right. */
export function Facts({ rows }: { rows: [label: string, fact: ReactNode][] }) {
  return <dl className="facts">{rows.filter(([, f]) => f !== null && f !== undefined && f !== '' && f !== false).map(([l, f]) => <div key={l}><dt>{l}</dt><dd>{f}</dd></div>)}</dl>;
}

export interface Column<T> { name: string; cell(row: T): ReactNode; number?: boolean }
/** A table on wide screens and a list of ruled rows on phones, from the same markup. The first column names the row. */
export function Table<T>({ label, columns, rows, id, empty }: { label: string; columns: Column<T>[]; rows: T[]; id(row: T): string; empty: ReactNode }) {
  if (!rows.length) return <div className="empty">{empty}</div>;
  return (
    <table className="table">
      <caption className="unseen">{label}</caption>
      <thead><tr>{columns.map(c => <th key={c.name} scope="col" className={c.number ? 'number' : undefined}>{c.name}</th>)}</tr></thead>
      <tbody>{rows.map(r => <tr key={id(r)}>{columns.map((c, i) => i === 0 ? <th key={c.name} scope="row">{c.cell(r)}</th> : <td key={c.name} data-label={c.name} className={c.number ? 'number' : undefined}>{c.cell(r)}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function Notice({ tone = 'quiet', title, children }: { tone?: 'quiet' | 'warn'; title: string; children?: ReactNode }) {
  return <div className={`notice ${tone}`} role={tone === 'warn' ? 'alert' : 'status'}><strong>{title}</strong>{children && <div>{children}</div>}</div>;
}
export const Problem = ({ problem, again }: { problem: ApiError; again?: () => void }) => <Notice tone="warn" title={problem.message}>{again && problem.status !== 404 && <Button look="quiet" onClick={again}>Try again</Button>}</Notice>;

/** Shows a problem, a quiet wait, or the page. */
export function Load<T>({ from, children }: { from: Loaded<T>; children(data: T): ReactNode }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (!from.loading || from.data) return; const t = setTimeout(() => setSlow(true), 300); return () => { clearTimeout(t); setSlow(false); }; }, [from.loading, from.data]);
  if (from.data) return <>{children(from.data)}</>;
  if (from.problem) return <Problem problem={from.problem} again={from.reload} />;
  return <p className="wait soft" role="status">{slow ? 'Loading' : ''}</p>;
}

/** A question that must be answered before going on. Uses the browser's own dialog, which keeps focus inside and closes with Escape. */
export function Ask({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className="ask" aria-labelledby={id} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}><div><h2 id={id}>{title}</h2>{open && children}</div></dialog>;
}

/** One bar a day. The same numbers are in the sentence beside it, so the picture is never the only way to read them. */
export function Days({ days, words }: { days: { day: string; total: number }[]; words: string }) {
  const most = Math.max(1, ...days.map(d => d.total)), w = 10;
  return <svg className="days" role="img" aria-label={words} viewBox={`0 0 ${days.length * w} 60`} preserveAspectRatio="none">{days.map((d, i) => { const tall = d.total ? Math.max(2, (d.total / most) * 58) : 1; return <rect key={d.day} className={d.total ? undefined : 'none'} x={i * w + 1.5} y={60 - tall} width={w - 3} height={tall} rx="1.5" />; })}</svg>;
}

/** Light or dark, at the top right of every page. Remembered in this browser. */
export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(document.documentElement.dataset.theme === 'dark'));
    watch.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  const change = () => { const next = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = next; try { localStorage.setItem('theme', next); } catch { /* private window: this visit only */ } };
  return (
    <button type="button" className="icon-button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={change}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path className="half" d="M12 4a8 8 0 0 1 0 16z" /></svg>
    </button>
  );
}

/** The bar at the top of every page: the name on the left, then whatever this side needs, then light or dark at the far right. */
export const Top = ({ name, children }: { name: ReactNode; children?: ReactNode }) => <header className="top wrap"><a className="skip" href="#main" onClick={e => { e.preventDefault(); document.querySelector<HTMLElement>('main')?.focus(); }}>Skip to the page</a>{name}<div className="top-end">{children}<ThemeToggle /></div></header>;
