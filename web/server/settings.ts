import { BlockList, isIP } from 'node:net';

export type SideName = 'shop' | 'studio' | 'office';
export const SIDES: SideName[] = ['shop', 'studio', 'office'];
const PORTS: Record<SideName, number> = { shop: 8787, studio: 8788, office: 8789 };

export interface SideSettings { name: SideName; port: number; /** Where people reach this side, such as https://shop.example.com */ origin: string }
export interface Settings {
  sides: SideSettings[]; host: string; dist: string;
  gallery: URL; orders: URL; serviceKey: string;
  /** Turns on sign-in without a password. For the practice shop only. */
  demo: boolean;
  /** Only these addresses may tell us, in X-Forwarded-For, who the visitor is. */
  proxies: BlockList;
  /** Multiplies every rate limit. Raised when the browser tests run, where every visitor has the same address. */
  rateScale: number;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
export const isLoopback = (hostname: string) => LOOPBACK.has(hostname);

/** Reads everything from the environment once, and reports every mistake together so they can be fixed in one go. */
export function readSettings(env: Record<string, string | undefined>, dist: string): Settings {
  const wrong: string[] = [];
  const need = (name: string, what: string) => { const v = env[name]?.trim(); if (!v) wrong.push(`${name} is missing: ${what}.`); return v ?? ''; };
  const address = (name: string, value: string): URL => {
    if (!value) return new URL('http://unset.invalid');
    const url = URL.canParse(value) ? new URL(value) : null;
    if (url && /^https?:$/.test(url.protocol) && url.pathname === '/' && !url.search && !url.username) return url;
    wrong.push(`${name} must be an address such as https://shop.example.com, with nothing after it.`);
    return new URL('http://unset.invalid');
  };
  const port = (name: string, usual: number) => {
    const n = env[name] ? Number(env[name]) : usual;
    if (!Number.isInteger(n) || n < 0 || n > 65535) wrong.push(`${name} must be a port number.`);
    return n;
  };

  const side = env.SIDE?.trim() || '', host = env.HOST?.trim() || '127.0.0.1', demo = env.DEMO === 'true';
  if (side !== 'all' && !SIDES.includes(side as SideName)) wrong.push('SIDE must be shop, studio, office or all.');
  if (env.DEMO && env.DEMO !== 'true' && env.DEMO !== 'false') wrong.push('DEMO must be true or false.');

  const sides = SIDES.filter(name => side === 'all' || side === name).map(name => {
    const own = port(side === 'all' ? `${name.toUpperCase()}_PORT` : 'PORT', PORTS[name]);
    const key = `${name.toUpperCase()}_URL`;
    // On this machine alone, the address people use is the one we listen on. Anywhere else we have to be told.
    const given = env[key]?.trim() || (host === '127.0.0.1' ? `http://127.0.0.1:${own}` : need(key, `the address people open for the ${name}`));
    const url = address(key, given);
    if (name !== 'shop' && url.protocol === 'http:' && !isLoopback(url.hostname) && url.hostname !== 'unset.invalid') wrong.push(`${key} must start with https, because people sign in there.`);
    return { name, port: own, origin: url.origin };
  });

  const gallery = address('GALLERY_URL', need('GALLERY_URL', 'where the gallery service listens'));
  const orders = address('ORDERS_URL', need('ORDERS_URL', 'where the orders service listens'));
  const serviceKey = need('SERVICE_KEY', 'the key the services expect, at least 24 characters');
  if (serviceKey && (serviceKey.length < 24 || !/^[\x21-\x7e]+$/.test(serviceKey))) wrong.push('SERVICE_KEY must be at least 24 plain characters without spaces.');

  const proxies = new BlockList();
  for (const entry of (env.TRUSTED_PROXIES ?? '').split(',').map(s => s.trim()).filter(Boolean)) {
    const [ip = '', bits] = entry.split('/'), kind = isIP(ip), most = kind === 6 ? 128 : 32, n = bits === undefined ? most : Number(bits);
    if (!kind || bits === '' || !Number.isInteger(n) || n < 0 || n > most) wrong.push(`TRUSTED_PROXIES has "${entry}", which is not an IP address or a range such as 10.0.0.0/8.`);
    else proxies.addSubnet(ip, n, kind === 6 ? 'ipv6' : 'ipv4');
  }
  const rateScale = env.RATE_SCALE ? Number(env.RATE_SCALE) : 1;
  if (!(rateScale > 0 && rateScale <= 1000)) wrong.push('RATE_SCALE must be a number above 0.');

  if (wrong.length) throw new SettingsProblem(wrong);
  return { sides, host, dist, gallery, orders, serviceKey, demo, proxies, rateScale };
}

export class SettingsProblem extends Error {
  constructor(wrong: string[]) { super(`The front door can't start yet.\n${wrong.map(w => `  - ${w}`).join('\n')}`); }
}
