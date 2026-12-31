import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type OutgoingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { constants, createBrotliCompress, createGzip } from 'node:zlib';
import type { Artist, Work } from '../src/shared/types.ts';
import { pack, type SiteFile } from './files.ts';
import { clientAddress, fromOurPages, ownOrigins, rightHost } from './guard.ts';
import { Limits, type Limit } from './limits.ts';
import { accepts, safeHeaders, sendJson, sendPacked, sendProblem, sendText } from './respond.ts';
import { API, DEMO_PEOPLE, PAGES, SHARED, type Route } from './routes.ts';
import { readBody, readJson, TooLarge, type Service } from './service.ts';
import { Session } from './session.ts';
import type { Settings, SideSettings } from './settings.ts';
import { artistCard, fill, workCard } from './share.ts';

export interface Door { settings: Settings; side: SideSettings; files: Map<string, SiteFile>; services: Record<'gallery' | 'orders', Service>; log(entry: Record<string, unknown>): void; /** How long a service may take, in milliseconds. */ patience?: number }

const READS = new Set(['GET', 'HEAD']);
const PLAIN_PATH = /^\/[\w./~-]*$/;
const SERVICE_PATH = /^\/(api|internal|actuator|pictures)(\/|$)/i;
const NO_ANSWER = 'The shop is not answering right now. Try again in a minute.';

export function createDoor({ settings, side, files, services, log, patience = 10_000 }: Door): Server {
  const origins = ownOrigins(side.origin), headers = safeHeaders(side.name, side.origin), limits = new Limits(settings.rateScale);
  const session = new Session(side.name, side.origin, settings.demo);
  const routes = settings.demo && side.name !== 'shop' ? [...API[side.name], DEMO_PEOPLE] : API[side.name];
  const index = files.get('/index.html');
  if (!index) throw new Error(`The ${side.name} has not been built.`);
  const html = index.body.toString('utf8');

  async function answer(req: IncomingMessage, res: ServerResponse, id: string): Promise<string> {
    const method = req.method ?? 'GET', url = req.url ?? '/', cut = url.indexOf('?');
    const path = cut < 0 ? url : url.slice(0, cut), query = cut < 0 ? '' : url.slice(cut);
    if (path === '/healthz') { sendJson(res, 200, { ok: true }); return path; }
    if (!rightHost(req, origins)) { sendText(res, 421); return 'wrong host'; }
    if (url.length > 4000 || !/^[\x21-\x7e]*$/.test(url)) { sendProblem(res, 400, 'check_request', "That address can't be read."); return 'unreadable'; }

    const address = clientAddress(req, settings.proxies);
    const tooMany = (kind: Limit) => {
      const wait = limits.take(kind, address);
      if (wait) sendProblem(res, 429, 'slow_down', `That was a lot of tries. Wait ${wait} ${wait === 1 ? 'second' : 'seconds'} and try again.`, { 'Retry-After': wait });
      return wait > 0;
    };
    const strange = () => { if (fromOurPages(req, side.name, origins)) return false; sendProblem(res, 403, 'wrong_place', 'This has to be sent from the shop\'s own page. Open the page again and retry.'); return true; };

    // Dots, percent signs and doubled slashes never appear in our addresses, so nothing here needs decoding.
    const clean = PLAIN_PATH.test(path) && !path.includes('//') && !/\/\.\.?(\/|$)/.test(path);
    if (clean && side.name !== 'shop' && method === 'POST' && (path === '/sign-in' || path === '/sign-out')) {
      if (strange() || tooMany('sign-in')) return path;
      if (path === '/sign-out') sendJson(res, 200, { ok: true }, { 'Set-Cookie': session.end() });
      else await signIn(req, res, id);
      return path;
    }

    const route = clean ? routes.find(r => r.path.test(path)) : undefined;
    if (route) {
      if (!route.methods.includes(method)) {
        // Two routes never share an address, so the methods of this one are all there are.
        sendProblem(res, 405, 'wrong_method', "That can't be done here.", { Allow: route.methods.join(', ') });
        return route.name;
      }
      if ((!READS.has(method) || side.name !== 'shop') && crossSite(req, method, strange)) return route.name;
      if (tooMany(route.limit)) return route.name;
      await passOn(req, res, id, route, path + query);
      return route.name;
    }
    if (SERVICE_PATH.test(path) || !READS.has(method)) {
      if (READS.has(method) || SERVICE_PATH.test(path)) sendProblem(res, 404, 'not_found', 'There is nothing at this address.');
      else sendText(res, 405, { Allow: 'GET, HEAD' });
      return 'nothing here';
    }
    return page(req, res, id, clean ? path : '', address);
  }

  /** Changes are always checked. On the signed-in sides, so is reading: another site has no business asking. */
  const crossSite = (req: IncomingMessage, method: string, strange: () => boolean) =>
    READS.has(method) ? ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'])) && strange() : strange();

  async function page(req: IncomingMessage, res: ServerResponse, id: string, path: string, address: string): Promise<string> {
    const file = path === '/index.html' ? undefined : files.get(path);
    if (file) { sendPacked(req, res, 200, file, file.type, file.cache); return 'file'; }
    if (path.length > 1 && path.endsWith('/')) { sendText(res, 308, { Location: path.replace(/\/$/, '') + (req.url!.includes('?') ? req.url!.slice(req.url!.indexOf('?')) : '') }); return 'slash'; }
    if (/\.\w+$/.test(path)) { sendText(res, 404); return 'no file'; }

    // Filling in a title asks the gallery, so it counts as a read. Someone over the limit still gets the page, without it.
    const shared = side.name === 'shop' && SHARED.test(path) && !limits.take('read', address) ? SHARED.exec(path) : null;
    if (shared) {
      const { status, card } = await look(shared[1]!, shared[2]!, id);
      const body = card ? await pack(Buffer.from(fill(html, { ...card, address: path }, side.origin)), 4) : index!;
      sendPacked(req, res, status, body, index!.type, 'no-cache');
      return `/${shared[1]}/{id}`;
    }
    const known = PAGES[side.name].some(p => p.test(path));
    sendPacked(req, res, known ? 200 : 404, index!, index!.type, 'no-cache');
    return known ? 'page' : 'no page';
  }

  /** What to say about a shared work or artist. When the gallery can't be asked, the page still opens, with its usual title. */
  async function look(kind: string, name: string, id: string) {
    try {
      const reply = await services.gallery({ method: 'GET', path: `/api/${kind}/${name}`, headers: inside(id), body: null, signal: AbortSignal.timeout(Math.min(patience, 1500)) });
      const data = await readJson<{ work?: Work; artist?: Artist; works?: Work[] }>(reply);
      if (reply.statusCode === 404) return { status: 404, card: null };
      if (reply.statusCode !== 200 || !data?.artist) return { status: 200, card: null };
      return { status: 200, card: data.work ? workCard({ ...data.work, artistName: data.artist.name }) : artistCard(data.artist, data.works ?? []) };
    } catch { return { status: 200, card: null }; }
  }

  const inside = (id: string): OutgoingHttpHeaders => ({ Accept: 'application/json', 'X-Service-Key': settings.serviceKey, 'X-Request-Id': id });

  /** The body of a change, or null after saying what is wrong with it. */
  async function body(req: IncomingMessage, res: ServerResponse, most: number): Promise<Buffer | null> {
    if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '') || req.headers['content-encoding']) { refuse(req, res, 415, 'check_request', 'This has to be sent as JSON.'); return null; }
    try { return await readBody(req, most); } catch (e) {
      if (!(e instanceof TooLarge)) throw e;
      refuse(req, res, 413, 'too_large', `That is too much to send at once. Keep it under ${most > 1_000_000 ? '700 KB for a picture' : '64 KB'}.`);
      return null;
    }
  }
  /** Says no while the browser may still be sending: the rest is thrown away for a moment, so the answer gets through. */
  function refuse(req: IncomingMessage, res: ServerResponse, status: number, code: string, message: string) {
    sendProblem(res, status, code, message, { Connection: 'close' });
    req.resume();
    const stop = setTimeout(() => req.socket.destroy(), 2000);
    req.once('close', () => clearTimeout(stop));
  }

  async function passOn(req: IncomingMessage, res: ServerResponse, id: string, route: Route, path: string) {
    const method = req.method!, ask: OutgoingHttpHeaders = inside(id);
    if (/^\/api\/(studio|office)\//.test(path)) {
      const token = session.token(req);
      if (!token) { sendProblem(res, 401, 'sign_in', 'Sign in to go on.'); return; }
      ask.Authorization = `Bearer ${token}`;
    }
    // Written out one by one. Whatever else the browser sent, a service key or a forwarded name included, stays here.
    if (route.orderKey && req.headers['x-order-key']) ask['X-Order-Key'] = req.headers['x-order-key'];
    if (req.headers['if-none-match'] && !path.startsWith('/api/')) ask['If-None-Match'] = req.headers['if-none-match'];
    const sent = READS.has(method) ? null : await body(req, res, route.most);
    if (!READS.has(method)) { if (!sent) return; ask['Content-Type'] = 'application/json'; }

    // A visitor who leaves stops a read. A change runs to its end, because the service may already have made it.
    const gone = new AbortController();
    if (READS.has(method)) res.once('close', () => gone.abort());
    let reply: IncomingMessage;
    try {
      reply = await services[route.to]({ method, path, headers: ask, body: sent, signal: AbortSignal.any([gone.signal, AbortSignal.timeout(patience)]) });
    } catch (e) {
      if (res.destroyed) return;
      log({ level: 'warn', id, side: side.name, service: route.to, problem: (e as { code?: string }).code ?? (e as Error).name });
      sendProblem(res, 502, 'no_answer', NO_ANSWER, { 'Retry-After': 30 });
      return;
    }
    await relay(req, res, id, route, reply);
  }

  async function relay(req: IncomingMessage, res: ServerResponse, id: string, route: Route, reply: IncomingMessage) {
    const status = reply.statusCode ?? 502, type = String(reply.headers['content-type'] ?? ''), picture = route.name.startsWith('/pictures/');
    // Only what we expect goes out: pictures from the picture address, JSON from every other.
    if (status !== 304 && !(picture && status === 200 ? /^image\/jpeg\b/ : /^application\/([\w.]+\+)?json\b/).test(type)) {
      reply.resume();
      if (status === 401) sendProblem(res, 401, 'sign_in', 'Sign in to go on.');
      else if (status === 404) sendProblem(res, 404, 'not_found', 'There is nothing at this address.');
      else if (status >= 400 && status < 500 && status !== 403) sendProblem(res, status, 'check_request', "That request can't be answered here.");
      else {
        // An empty 403 means the service did not accept our key. That is ours to fix, not the visitor's.
        log({ level: 'error', id, side: side.name, service: route.to, problem: 'unexpected answer', status });
        sendProblem(res, 502, 'no_answer', NO_ANSWER, { 'Retry-After': 30 });
      }
      return;
    }
    const out: OutgoingHttpHeaders = { 'Cache-Control': picture && (status === 200 || status === 304) ? 'public, max-age=31536000, immutable' : 'no-store' };
    if (type) out['Content-Type'] = type;
    if (picture && reply.headers.etag) out.ETag = reply.headers.etag;
    if (reply.headers['retry-after']) out['Retry-After'] = reply.headers['retry-after'];
    const size = Number(reply.headers['content-length'] ?? Infinity);
    const coding = route.open && req.method === 'GET' && size > 1000 && !reply.headers['content-encoding'] ? ['br', 'gzip'].find(c => accepts(req, c)) : undefined;
    if (route.open) out.Vary = 'Accept-Encoding';
    if (coding) out['Content-Encoding'] = coding;
    else if (Number.isFinite(size)) out['Content-Length'] = size;
    res.writeHead(status, out);
    if (coding) await pipeline(reply, coding === 'br' ? createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : createGzip(), res);
    else await pipeline(reply, res);
  }

  /** Practice shop only: swaps a known person's address for a signed token, and keeps the token out of the page's reach. */
  async function signIn(req: IncomingMessage, res: ServerResponse, id: string) {
    if (!settings.demo) { req.resume(); sendProblem(res, 404, 'not_found', 'There is nothing at this address.'); return; }
    const sent = await body(req, res, 2000);
    if (!sent) return;
    try {
      const reply = await services.gallery({ method: 'POST', path: '/api/demo/sign-in', headers: { ...inside(id), 'Content-Type': 'application/json' }, body: sent, signal: AbortSignal.timeout(patience) });
      const data = await readJson<{ token?: string; code?: string; message?: string }>(reply);
      if (reply.statusCode === 200 && typeof data?.token === 'string') { sendJson(res, 200, { ok: true }, { 'Set-Cookie': session.start(data.token) }); return; }
      if (data?.message && reply.statusCode! >= 400 && reply.statusCode! < 500) { sendJson(res, reply.statusCode!, data); return; }
      log({ level: 'error', id, side: side.name, service: 'gallery', problem: 'sign-in failed', status: reply.statusCode });
    } catch (e) {
      log({ level: 'warn', id, side: side.name, service: 'gallery', problem: (e as { code?: string }).code ?? (e as Error).name });
    }
    sendProblem(res, 502, 'no_answer', NO_ANSWER, { 'Retry-After': 30 });
  }

  const server = createServer({ headersTimeout: 10_000, requestTimeout: 30_000, keepAliveTimeout: 65_000, maxHeaderSize: 16 * 1024 }, (req, res) => {
    const id = randomUUID(), began = performance.now();
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    res.setHeader('X-Request-Id', id);
    // No address, name, order number or search words: enough to see what is slow or failing, and nothing about who.
    const note = (what: string) => {
      if (what === '/healthz') return;
      const write = () => log({ level: 'info', id, side: side.name, method: req.method, what, status: res.statusCode, ms: Math.round(performance.now() - began), ...(res.writableFinished ? {} : { cut: true }) });
      if (res.closed) write(); else res.once('close', write);
    };
    answer(req, res, id).then(note, (e: unknown) => {
      note('failed');
      // A code such as ECONNRESET means the line was cut. Anything without one is a mistake of ours.
      if (!(e as { code?: string }).code) log({ level: 'error', id, side: side.name, problem: e instanceof Error ? e.stack : String(e) });
      if (!res.destroyed && !res.headersSent) sendProblem(res, 500, 'unexpected', 'Something went wrong on our side. Try again in a minute.');
      else res.destroy();
    });
  });
  server.setTimeout(120_000);
  return server;
}
