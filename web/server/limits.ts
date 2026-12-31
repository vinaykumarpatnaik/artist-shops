import { isIP } from 'node:net';

export type Limit = 'read' | 'write' | 'find' | 'sign-in';
const PER_MINUTE: Record<Limit, number> = { read: 600, write: 120, find: 10, 'sign-in': 10 };
const MINUTE = 60_000, MOST_VISITORS = 50_000;

/** One home connection has a whole /64 of IPv6 addresses, so they count as one visitor. */
export function visitor(address: string): string {
  if (isIP(address) !== 6) return address;
  const [head = '', tail] = address.split('%')[0]!.split('::'), left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map(part => parseInt(part, 16).toString(16)).join(':');
}

/** A bucket per visitor and kind of request that refills evenly. Kept in memory: each front door counts for itself. */
export class Limits {
  readonly #buckets = new Map<string, { left: number; at: number }>();
  readonly #scale: number; readonly #now: () => number;
  constructor(scale = 1, now: () => number = Date.now) { this.#scale = scale; this.#now = now; }

  /** Zero when the request may go on, or the seconds to wait. */
  take(kind: Limit, address: string): number {
    const most = Math.max(1, PER_MINUTE[kind] * this.#scale), key = `${kind} ${visitor(address)}`, now = this.#now(), old = this.#buckets.get(key);
    const left = old ? Math.min(most, old.left + ((now - old.at) / MINUTE) * most) : most;
    // Taken out and put back, so the oldest visitors stay at the front and go first when there are too many.
    this.#buckets.delete(key);
    if (this.#buckets.size >= MOST_VISITORS) this.#buckets.delete(this.#buckets.keys().next().value!);
    this.#buckets.set(key, { left: left >= 1 ? left - 1 : left, at: now });
    return left >= 1 ? 0 : Math.ceil(((1 - left) / most) * 60);
  }
}
