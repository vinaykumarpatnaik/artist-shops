import type { IncomingMessage } from 'node:http';
import { isIP, type BlockList } from 'node:net';
import { isLoopback, type SideName } from './settings.ts';

/** The addresses this side answers to. On this machine, 127.0.0.1 and localhost are the same place. */
export function ownOrigins(origin: string): Set<string> {
  const url = new URL(origin);
  return new Set(isLoopback(url.hostname) ? ['127.0.0.1', 'localhost', '[::1]'].map(h => `${url.protocol}//${h}${url.port && `:${url.port}`}`) : [url.origin]);
}

/** Stops another site's name from being pointed at this address to read it as if it were its own. */
export function rightHost(req: IncomingMessage, origins: Set<string>): boolean {
  const host = (req.headers.host ?? '').toLowerCase();
  for (const origin of origins) if (new URL(origin).host === host) return true;
  return false;
}

/** Was this change sent from our own pages? The browser fills in both headers, and a page can't fake them. */
export function fromOurPages(req: IncomingMessage, side: SideName, origins: Set<string>): boolean {
  const site = req.headers['sec-fetch-site'], origin = req.headers.origin;
  if (site !== undefined && site !== 'same-origin') return false;
  if (origin !== undefined && !origins.has(origin.toLowerCase())) return false;
  // Neither header means it is no browser we know. The shop holds no sign-in, so there is nothing to borrow there.
  return side === 'shop' || site !== undefined || origin !== undefined;
}

const plain = (ip: string) => ip.replace(/^::ffff:(?=\d+\.)/i, '');
const trusted = (ip: string, proxies: BlockList) => { const kind = isIP(ip); return kind !== 0 && proxies.check(ip, kind === 6 ? 'ipv6' : 'ipv4'); };

/**
 * Who is asking. X-Forwarded-For counts only when a proxy we were told to trust sent it, and is read from the
 * right: each proxy adds the address it saw at the end, and everything further left can be made up.
 */
export function clientAddress(req: IncomingMessage, proxies: BlockList): string {
  let address = plain(req.socket.remoteAddress ?? '');
  const chain = String(req.headers['x-forwarded-for'] ?? '').split(',').map(s => plain(s.trim()));
  while (trusted(address, proxies) && chain.length) {
    const next = chain.pop()!;
    if (!isIP(next)) break;
    address = next;
  }
  return address;
}
