import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ApiError } from '../shared/api.ts';
import { useSide } from '../shared/side.tsx';
import type { BasketLine, OrderRequest, Quote } from '../shared/types.ts';

/** An order made in this browser. `access` is what opens it, so it stays here and never goes into an address. */
export interface KeptOrder { id: string; access: string; at: number }

/** An order that was sent and not answered yet. Kept so that trying again can never buy twice, even after a reload. */
export type Attempt = OrderRequest;

interface Shop {
  lines: BasketLine[];
  /** How many of one choice are in the basket. */
  has(sku: string): number;
  /** Zero takes the line out. */
  put(sku: string, qty: number): void;
  empty(): void;
  orders: KeptOrder[];
  keepOrder(id: string, access: string): void;
  clearOrders(): void;
  /** Read aloud by screen readers. */
  say(text: string): void;
  /** The order that was placed a moment ago, for its small celebration. */
  placed: RefObject<string | null>;
  /** What was typed at checkout. In memory only, so a look back at the basket loses nothing. */
  typed: RefObject<unknown>;
}
const Context = createContext<Shop | null>(null);
export function useShop() { const s = useContext(Context); if (!s) throw new Error('ShopState is missing'); return s; }

/** What is in the browser may be old or changed by hand, so only lines that make sense are read. */
function readLines(kept: unknown): BasketLine[] {
  if (!Array.isArray(kept)) return [];
  return kept.filter((l): l is BasketLine => typeof l?.sku === 'string' && /^[\w.:-]{1,100}$/.test(l.sku) && Number.isInteger(l.qty) && l.qty > 0 && l.qty < 1000).map(l => ({ sku: l.sku, qty: l.qty }));
}
function readOrders(kept: unknown): KeptOrder[] {
  return Array.isArray(kept) ? kept.filter((o): o is KeptOrder => typeof o?.id === 'string' && typeof o.access === 'string' && typeof o.at === 'number') : [];
}

export function ShopState({ children }: { children: ReactNode }) {
  const { keep } = useSide();
  const [lines, setLines] = useState(() => readLines(keep.get('basket'))), [orders, setOrders] = useState(() => readOrders(keep.get('orders')));
  const [said, setSaid] = useState(''), placed = useRef<string | null>(null), typed = useRef<unknown>(null);

  // Always starts from what is kept, so two open tabs add to one basket instead of overwriting each other.
  const change = useCallback((next: (now: BasketLine[]) => BasketLine[]) => { const all = next(readLines(keep.get('basket'))); keep.set('basket', all); setLines(all); }, [keep]);
  useEffect(() => {
    const look = () => { if (!document.hidden) { setLines(readLines(keep.get('basket'))); setOrders(readOrders(keep.get('orders'))); } };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [keep]);

  const shop = useMemo<Shop>(() => ({
    lines, orders, placed, typed,
    has: sku => lines.find(l => l.sku === sku)?.qty ?? 0,
    put: (sku, qty) => change(now => qty < 1 ? now.filter(l => l.sku !== sku) : now.some(l => l.sku === sku) ? now.map(l => l.sku === sku ? { sku, qty } : l) : [...now, { sku, qty }]),
    empty: () => change(() => []),
    keepOrder: (id, access) => { const all = [{ id, access, at: Date.now() }, ...readOrders(keep.get('orders')).filter(o => o.id !== id)].slice(0, 50); keep.set('orders', all); setOrders(all); },
    clearOrders: () => { keep.set('orders', []); setOrders([]); },
    say: setSaid,
  }), [lines, orders, change, keep]);
  return <Context value={shop}>{children}<p className="unseen" role="status">{said}</p></Context>;
}

export interface Priced { quote: Quote | null; problem: ApiError | null; loading: boolean; again(): void; set(quote: Quote): void }
/** Every sum on the page comes from here. The browser never adds up money. */
export function useQuote(lines: BasketLine[], delivery: string | undefined): Priced {
  const { api } = useSide(), [state, setState] = useState<{ quote: Quote | null; problem: ApiError | null; loading: boolean }>({ quote: null, problem: null, loading: true }), [turn, setTurn] = useState(0);
  const body = JSON.stringify({ lines, ...(delivery ? { delivery } : {}) });
  useEffect(() => {
    const stop = new AbortController();
    setState(s => ({ ...s, loading: true }));
    api.post<Quote>('/api/quote', JSON.parse(body), { signal: stop.signal })
      .then(quote => { if (!stop.signal.aborted) setState({ quote, problem: null, loading: false }); })
      .catch((e: unknown) => { if (!stop.signal.aborted) setState(s => ({ quote: s.quote, problem: e instanceof ApiError ? e : new ApiError(0, null), loading: false })); });
    return () => stop.abort();
  }, [api, body, turn]);
  return { ...state, again: useCallback(() => setTurn(t => t + 1), []), set: useCallback((quote: Quote) => setState({ quote, problem: null, loading: false }), []) };
}

/** randomUUID is missing on plain http and in some older in-app browsers. */
export function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64; b[8] = (b[8]! & 63) | 128;
  return [...b].map((n, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + n.toString(16).padStart(2, '0')).join('');
}
