import type { IncomingMessage } from 'node:http';
import { isLoopback, type SideName } from './settings.ts';

const EIGHT_HOURS = 8 * 60 * 60;
const TOKEN = /^[\w-]+\.[\w-]+\.[\w-]+$/;

/**
 * The practice shop's sign-in, held in a cookie the page's own code can't read.
 * Cookies on one machine are shared between ports, so each side has its own name.
 */
export class Session {
  readonly #name: string; readonly #end: string; readonly #demo: boolean;
  constructor(side: SideName, origin: string, demo: boolean) {
    const url = new URL(origin), plainLocal = url.protocol === 'http:' && isLoopback(url.hostname);
    // The __Host- prefix makes the browser refuse a cookie of this name from any neighboring address.
    this.#name = plainLocal ? `${side}_session` : `__Host-${side}_session`;
    this.#end = `; Path=/; HttpOnly; SameSite=Strict${plainLocal ? '' : '; Secure'}`;
    this.#demo = demo;
  }

  /** The signed token that says who this is. The services check the signature; this only passes it on. */
  token(req: IncomingMessage): string | null {
    const access = req.headers['cf-access-jwt-assertion'];
    if (typeof access === 'string' && TOKEN.test(access)) return access;
    if (!this.#demo) return null;
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const at = part.indexOf('=');
      if (part.slice(0, at).trim() === this.#name) { const value = part.slice(at + 1).trim(); return TOKEN.test(value) ? value : null; }
    }
    return null;
  }

  start(token: string): string {
    if (!TOKEN.test(token)) throw new Error('The gallery service sent something that is not a token.');
    return `${this.#name}=${token}; Max-Age=${EIGHT_HOURS}${this.#end}`;
  }
  end(): string { return `${this.#name}=; Max-Age=0${this.#end}`; }
}
