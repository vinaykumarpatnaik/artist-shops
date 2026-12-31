import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, type LinkProps } from 'react-router';
import { ApiError, type Api } from './api.ts';
import { formatMoney } from './money.ts';
import type { Settings } from './types.ts';

/**
 * What every page gets from around it. The real sites and the public demo fill this in differently,
 * so pages never call fetch, read localStorage or build an address on their own.
 */
export interface Side {
  api: Api;
  /** Put in front of every address, such as "/studio" in the demo, where three sides share one page. */
  prefix: string;
  /** Turns a work's image into an address the browser can load. */
  picture(image: string): string;
  /** Kept in this browser only. Falls back to memory when storage is blocked. */
  keep: { get<T>(name: string): T | null; set(name: string, value: unknown): void };
  settings: Settings;
}
const Context = createContext<Side | null>(null);
export const SideProvider = ({ side, children }: { side: Side; children: ReactNode }) => <Context value={side}>{children}</Context>;
export function useSide() { const s = useContext(Context); if (!s) throw new Error('SideProvider is missing'); return s; }

/** A link inside this side. */
export function Go({ to, ...rest }: Omit<LinkProps, 'to'> & { to: string }) { return <Link to={useSide().prefix + to} {...rest} />; }
export function useGo() {
  const navigate = useNavigate(), { prefix } = useSide();
  return useCallback((to: string, options?: { replace?: boolean }) => { void navigate(prefix + to, options); }, [navigate, prefix]);
}
export function useMoney() { const { settings: s } = useSide(); return useCallback((n: number) => formatMoney(n, s.currency, s.locale), [s]); }

export interface Loaded<T> { data: T | null; problem: ApiError | null; loading: boolean; reload(): void; set(data: T): void }
/** Loads from the API and drops answers that arrive after the address changed. The last data stays while new data loads. */
export function useLoad<T>(path: string | null, key?: string): Loaded<T> {
  const { api } = useSide(), [state, setState] = useState<{ data: T | null; problem: ApiError | null; loading: boolean }>({ data: null, problem: null, loading: path !== null }), [turn, setTurn] = useState(0);
  useEffect(() => {
    if (path === null) return;
    const stop = new AbortController();
    setState(s => ({ ...s, loading: true }));
    api.get<T>(path, { signal: stop.signal, ...(key ? { key } : {}) })
      .then(data => { if (!stop.signal.aborted) setState({ data, problem: null, loading: false }); })
      .catch((e: unknown) => { if (!stop.signal.aborted) setState({ data: null, problem: e instanceof ApiError ? e : new ApiError(0, null), loading: false }); });
    return () => stop.abort();
  }, [api, path, key, turn]);
  return { ...state, reload: useCallback(() => setTurn(t => t + 1), []), set: useCallback((data: T) => setState({ data, problem: null, loading: false }), []) };
}

/** Sets the browser's title, and moves focus to the new page's heading after a link is followed, as a full page load would. */
export function usePage(title: string) {
  const { settings } = useSide(), first = useRef(true);
  useEffect(() => { document.title = title ? `${title}, ${settings.name}` : settings.name; }, [title, settings.name]);
  useEffect(() => { if (first.current) { first.current = false; if (history.state?.idx > 0) document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true }); } }, []);
}

const memory = new Map<string, string>();
export function browserKeep(space: string): Side['keep'] {
  return {
    get<T>(name: string) { try { const t = localStorage.getItem(`${space}.${name}`) ?? memory.get(`${space}.${name}`); return t ? (JSON.parse(t) as T) : null; } catch { return null; } },
    set(name, value) { const t = JSON.stringify(value); memory.set(`${space}.${name}`, t); try { localStorage.setItem(`${space}.${name}`, t); } catch { /* private window: memory only */ } },
  };
}
