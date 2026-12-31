import demo from '../../../contract/demo.json';
import type { Me } from '../shared/types.ts';
import { block, Check, flag, forbidden, line, missing, Refusal, text, unreadable, type Given } from './check.ts';
import { Gallery } from './gallery.ts';
import { Orders } from './orders.ts';
import { Pictures } from './pictures.ts';
import { draftListing } from './search/listing.ts';
import { pastOrders } from './seed.ts';
import { SETTINGS } from './settings.ts';
import type { Room, SideName, State } from './state.ts';
import type { Tab } from './tab.ts';

export interface Service { answer(side: SideName, path: string, init: RequestInit): Promise<Response>; picture(image: string): string | null }

interface Call { side: SideName; given: Given; query: URLSearchParams; key: string | null }
type Route = [method: string, path: RegExp, answer: (call: Call, id: string) => object, status?: number];

/** Both services and the front door, answering inside the page. Nothing here opens a connection. */
export function startService(tab: Tab, now: () => number = Date.now): Service {
  const pictures = new Pictures(tab), room: Room = { state: read(tab) ?? fresh(now()), now, changes: 0 }, gallery = new Gallery(room, pictures), orders = new Orders(room, gallery);
  let saved = JSON.stringify(room.state);

  const person = (side: SideName): Me => {
    const email = room.state.signedIn[side], found = room.state.people.find(p => p.email === email);
    if (!email) throw new Refusal(401, 'sign_in', 'Sign in to go on.');
    if (!found) throw forbidden();
    return found;
  };
  /** Always the signed-in artist's own id, never one from the request. */
  const artist = ({ side }: Call) => { const { artistId } = person(side); if (!artistId) throw forbidden(); return artistId; };
  const owner = ({ side }: Call) => { if (person(side).role !== 'owner') throw forbidden(); };
  const opened = (c: Call, id: string) => orders.open(id, c.key);

  const routes: Route[] = [
    ['GET', /^\/api\/settings$/, () => SETTINGS],
    ['GET', /^\/api\/works$/, c => gallery.find(c.query)],
    ['GET', /^\/api\/works\/([^/]+)$/, (_, id) => gallery.work(id)],
    ['GET', /^\/api\/artists$/, () => gallery.artists()],
    ['GET', /^\/api\/artists\/([^/]+)$/, (_, id) => gallery.artistPage(id)],

    ['POST', /^\/api\/quote$/, c => orders.quote(c.given)],
    ['POST', /^\/api\/orders$/, c => orders.place(c.given), 201],
    ['POST', /^\/api\/orders\/find$/, c => orders.find(c.given)],
    ['GET', /^\/api\/orders\/([^/]+)$/, (c, id) => orders.seen(opened(c, id))],
    ['POST', /^\/api\/orders\/([^/]+)\/confirm$/, (c, id) => { const o = opened(c, id); orders.confirm(o, flag(c.given.accept)); return orders.seen(o); }],
    ['POST', /^\/api\/orders\/([^/]+)\/cancel$/, (c, id) => { const o = opened(c, id); orders.cancel(o); return orders.seen(o); }],
    ['POST', /^\/api\/orders\/([^/]+)\/forget$/, (c, id) => { const o = opened(c, id); orders.forget(o); return orders.seen(o); }],

    ['GET', /^\/api\/demo\/people$/, () => ({ people: [...room.state.people].sort((a, b) => (a.role === b.role ? (a.name < b.name ? -1 : 1) : a.role === 'owner' ? -1 : 1)) })],
    ['POST', /^\/sign-in$/, c => {
      const email = (text(c.given.email) ?? '').trim().toLowerCase();
      if (!room.state.people.some(p => p.email === email)) throw missing('This person');
      room.state.signedIn[c.side] = email;
      return { ok: true };
    }],
    ['POST', /^\/sign-out$/, c => { room.state.signedIn[c.side] = null; return { ok: true }; }],
    ['GET', /^\/api\/(?:studio|office)\/me$/, c => person(c.side)],

    ['GET', /^\/api\/studio\/works$/, c => ({ works: gallery.own(artist(c)) })],
    ['POST', /^\/api\/studio\/works$/, c => ({ work: gallery.add(artist(c), c.given) }), 201],
    ['GET', /^\/api\/studio\/works\/([^/]+)$/, (c, id) => ({ work: gallery.ownWork(artist(c), id) })],
    ['PUT', /^\/api\/studio\/works\/([^/]+)$/, (c, id) => ({ work: gallery.change(artist(c), id, c.given) })],
    ['POST', /^\/api\/studio\/works\/([^/]+)\/state$/, (c, id) => ({ work: gallery.setState(artist(c), id, c.given) })],
    ['POST', /^\/api\/studio\/stock$/, c => ({ work: gallery.stock(artist(c), c.given) })],
    ['POST', /^\/api\/studio\/draft$/, c => {
      artist(c);
      const check = new Check(), words = check.block('words', c.given.words, 2000);
      check.need(block(words) !== '', 'words', 'Say a few words about the work.');
      check.done();
      return draftListing(words);
    }],
    ['POST', /^\/api\/studio\/pictures$/, c => pictures.add(artist(c), text(c.given.data))],
    ['GET', /^\/api\/studio\/page$/, c => ({ artist: gallery.page(artist(c)) })],
    ['PUT', /^\/api\/studio\/page$/, c => ({ artist: gallery.changePage(artist(c), c.given) })],
    ['GET', /^\/api\/studio\/parcels$/, c => orders.parcels(artist(c), c.query.get('state'), c.query.get('before'))],
    ['GET', /^\/api\/studio\/parcels\/([^/]+)$/, (c, id) => orders.parcel(artist(c), id)],
    ['POST', /^\/api\/studio\/parcels\/([^/]+)\/step$/, (c, id) => orders.step(artist(c), id, c.given)],
    ['POST', /^\/api\/studio\/parcels\/([^/]+)\/refund$/, (c, id) => orders.refund(artist(c), id, c.given)],
    ['GET', /^\/api\/studio\/sales$/, c => orders.studioSales(artist(c))],

    ['GET', /^\/api\/office\/artists$/, c => { owner(c); return gallery.officeArtists(); }],
    ['POST', /^\/api\/office\/artists$/, c => { owner(c); return { artist: gallery.addArtist(c.given) }; }, 201],
    ['PUT', /^\/api\/office\/artists\/([^/]+)$/, (c, id) => { owner(c); return { artist: gallery.changeArtist(id, c.given) }; }],
    ['GET', /^\/api\/office\/orders$/, c => { owner(c); return orders.orders(line(c.query.get('q'), 100), c.query.get('before')); }],
    ['GET', /^\/api\/office\/orders\/([^/]+)$/, (c, id) => { owner(c); return orders.order(id); }],
    ['POST', /^\/api\/office\/parcels\/([^/]+)\/refund$/, (c, id) => { owner(c); return orders.refund(null, id, c.given); }],
    ['GET', /^\/api\/office\/sales$/, c => { owner(c); return orders.officeSales(); }],
  ];

  const keep = () => { room.changes++; saved = JSON.stringify(room.state); tab.set('state', saved); };
  return {
    picture: image => pictures.address(image),
    async answer(side, path, init) {
      init.signal?.throwIfAborted();
      const { pathname, searchParams: query } = new URL(path, 'http://demo.invalid'), method = init.method ?? 'GET';
      if (orders.expire()) keep();
      try {
        for (const [verb, shape, answer, status = 200] of routes) {
          const match = verb === method ? shape.exec(pathname) : null;
          if (!match) continue;
          const body = answer({ side, query, given: method === 'GET' ? {} : readBody(init.body), key: new Headers(init.headers).get('X-Order-Key') }, match[1] ?? '');
          // Written out before anything else can happen to it, so a page never holds a piece of the state itself.
          const sent = reply(status, body);
          if (method !== 'GET') keep();
          return sent;
        }
        return reply(404, { code: 'not_found', message: 'There is nothing at this address.' });
      } catch (e) {
        // All or nothing, as in a database.
        if (method !== 'GET') { room.state = JSON.parse(saved) as State; room.changes++; }
        if (e instanceof Refusal) return reply(e.status, { code: e.code, message: e.message, ...e.extra });
        console.error(e);
        return reply(500, { code: 'unexpected', message: 'Something went wrong on our side. Try again in a minute.' });
      }
    },
  };
}

const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function readBody(body: RequestInit['body']): Given {
  let given: unknown;
  try { given = JSON.parse(String(body ?? '')); } catch { throw unreadable(); }
  if (typeof given !== 'object' || given === null || Array.isArray(given)) throw unreadable();
  return given as Given;
}

/** The gallery as contract/demo.json describes it, with a month of orders behind it, and someone signed in on each side. */
export function fresh(now: number): State {
  const { artists, people, works } = structuredClone(demo) as unknown as Pick<State, 'artists' | 'people' | 'works'>, first = (role: Me['role']) => people.find(p => p.role === role)?.email ?? null;
  const state: State = { artists, people, works: works.sort((a, b) => (a.id < b.id ? -1 : 1)), orders: [], checkouts: {}, signedIn: { shop: null, studio: first('artist'), office: first('owner') } };
  return { ...state, orders: pastOrders(state, now) };
}

/** What this tab kept from before a reload. Anything that doesn't look right is left behind. */
function read(tab: Tab): State | null {
  try {
    const s = JSON.parse(tab.get('state') ?? 'null') as State | null;
    return s && [s.artists, s.people, s.works, s.orders].every(Array.isArray) && s.checkouts && s.signedIn ? s : null;
  } catch { return null; }
}
