import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { BlockList, connect as dial, type AddressInfo } from 'node:net';
import { createDoor } from '../server/door.ts';
import { pack, type SiteFile } from '../server/files.ts';
import { connect } from '../server/service.ts';
import type { Settings, SideName } from '../server/settings.ts';

export const KEY = 'test-only-key-0123456789abcdef';
export const TOKEN = 'aaa.bbb.ccc';
export const INDEX = '<!doctype html><html><head><title>Example wall</title><meta name="description" content="Old words"></head><body><div id="root"></div></body></html>';

export interface Heard { method: string; url: string; headers: IncomingHttpHeaders; body: string }
export type Reply = (req: IncomingMessage, res: ServerResponse, body: string) => void;
export const json = (value: unknown, status = 200): Reply => (_req, res) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };

const open: (() => Promise<unknown>)[] = [];
export async function closeAll() { await Promise.all(open.splice(0).map(close => close())); }
const listen = (server: Server, port = 0) => new Promise<number>(done => server.listen(port, '127.0.0.1', () => {
  open.push(() => new Promise(end => { server.close(end); server.closeAllConnections(); }));
  done((server.address() as AddressInfo).port);
}));

/** A real service on a real port that remembers what it was asked. */
export async function stub(name: string) {
  const heard: Heard[] = [], state = { reply: json({ from: name }) as Reply };
  const port = await listen(createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (p: Buffer) => parts.push(p)).on('end', () => {
      const body = Buffer.concat(parts).toString();
      heard.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      state.reply(req, res, body);
    }).on('error', () => {});
  }));
  return { heard, state, url: new URL(`http://127.0.0.1:${port}`) };
}

const freePort = async () => { const s = createServer(); const port = await new Promise<number>(d => s.listen(0, '127.0.0.1', () => d((s.address() as AddressInfo).port))); await new Promise(d => s.close(d)); return port; };

export interface Options { side?: SideName; origin?: string; demo?: boolean; proxies?: string[]; rateScale?: number; patience?: number; files?: Record<string, string>; gallery?: URL }
export async function door(options: Options = {}) {
  const side = options.side ?? 'shop', gallery = await stub('gallery'), orders = await stub('orders'), port = await freePort(), logs: Record<string, unknown>[] = [];
  const origin = options.origin ?? `http://127.0.0.1:${port}`, proxies = new BlockList();
  for (const p of options.proxies ?? []) proxies.addAddress(p);
  const files = new Map<string, SiteFile>();
  for (const [path, text] of Object.entries({ '/index.html': INDEX, ...options.files })) files.set(path, { ...(await pack(Buffer.from(text), 5)), type: path.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8', cache: path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
  const settings: Settings = { sides: [], host: '127.0.0.1', dist: '', gallery: options.gallery ?? gallery.url, orders: orders.url, serviceKey: KEY, demo: options.demo ?? false, proxies, rateScale: options.rateScale ?? 1 };
  const links = { gallery: connect(settings.gallery), orders: connect(settings.orders) };
  open.push(async () => { links.gallery.close(); links.orders.close(); });
  await listen(createDoor({ settings, side: { name: side, port, origin }, files, services: links, log: e => logs.push(e), ...(options.patience ? { patience: options.patience } : {}) }), port);
  const ours = { Host: new URL(origin).host };

  /** Sends exactly what it is told, unlike fetch, which tidies addresses and refuses some headers. */
  function ask(method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer): Promise<Answer> {
    return new Promise((done, fail) => {
      const req = request({ host: '127.0.0.1', port, method, path, headers: { ...ours, ...headers }, agent: false }, res => {
        const parts: Buffer[] = [];
        res.on('data', (p: Buffer) => parts.push(p)).on('error', fail).on('end', () => {
          const raw = Buffer.concat(parts);
          done({ status: res.statusCode!, headers: res.headers, raw, text: raw.toString(), json: () => JSON.parse(raw.toString()) as Record<string, unknown> });
        });
      });
      req.on('error', fail);
      req.end(body);
    });
  }
  /** A change, as our own page would send it. */
  const write = (method: string, path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
    ask(method, path, { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', ...headers }, JSON.stringify(body));
  /** Raw bytes on the line, for requests that no well-behaved client would send. */
  const wire = (text: string) => new Promise<string>((done, fail) => {
    let got = '';
    const line = dial(port, '127.0.0.1', () => line.write(text));
    line.on('data', d => { got += d.toString(); }).on('close', () => done(got)).on('error', fail);
  });
  return { ask, write, wire, gallery, orders, logs, origin, port };
}
export interface Answer { status: number; headers: IncomingHttpHeaders; raw: Buffer; text: string; json(): Record<string, unknown> }
