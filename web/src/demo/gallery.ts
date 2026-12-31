import type { Artist, BasketLine, Choice, OfficeArtist, Work, WorkState } from '../shared/types.ts';
import { COLORS, FEELINGS, KINDS, SIZES } from '../shared/words.ts';
import { bad, Check, conflict, flag, isEmail, line, list, missing, part, text, whole, type Given } from './check.ts';
import type { Pictures } from './pictures.ts';
import type { Item } from './pricing.ts';
import { ArtSearch } from './search/search.ts';
import type { Room, SavedWork } from './state.ts';

const MOST_STOCK = 9999, MOST_PRICE = 100_000_000, STATES: Record<WorkState, true> = { draft: true, live: true, hidden: true };
const has = <T extends string>(all: Record<T, unknown>, v: string | null): v is T => v !== null && Object.hasOwn(all, v);
const changed = () => conflict('changed', 'This was changed somewhere else. Load it again, then make your change.');
const byName = (a: Artist, b: Artist) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1);

/** Readable ids for addresses. The studio has a page at /works/new, so nothing else may have that address. */
function slug(from: string, most: number, otherwise: string) {
  let t = from.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (t.length > most) t = t.slice(0, most).replace(/-+[^-]*$/, '');
  return !t || t === 'new' ? otherwise : t;
}
function free(base: string, taken: (id: string) => boolean) { let id = base; for (let n = 2; taken(id); n++) id = `${base}-${n}`; return id; }

/** Artists, works and stock, as services/gallery keeps them. */
export class Gallery {
  readonly #room: Room; readonly #pictures: Pictures;
  #wall: { at: number; works: Map<string, Work>; search: ArtSearch } | null = null;
  constructor(room: Room, pictures: Pictures) { this.#room = room; this.#pictures = pictures; }
  get #state() { return this.#room.state; }

  #artist(id: string) { const a = this.#state.artists.find(x => x.id === id); if (!a) throw missing('This artist'); return a; }
  #shown = (w: SavedWork): Work => ({ ...w, artistName: this.#artist(w.artistId).name });

  /** Live works of active artists, newest first, with a search over them. Built again after a change. */
  #live() {
    if (this.#wall?.at === this.#room.changes) return this.#wall;
    const works = this.#state.works.filter(w => w.state === 'live' && this.#artist(w.artistId).active).map(this.#shown)
      .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0) || (a.id < b.id ? -1 : 1));
    return (this.#wall = { at: this.#room.changes, works: new Map(works.map(w => [w.id, w])), search: new ArtSearch(works) });
  }
  #by(artistId: string) { return [...this.#live().works.values()].filter(w => w.artistId === artistId); }

  // The buyer's side

  find(ask: URLSearchParams) {
    const { works, search } = this.#live(), known = <T extends string>(name: string, all: Record<T, unknown>) => { const v = ask.get(name); return has(all, v) ? v : null; };
    const number = (name: string) => { const v = ask.get(name); return v && /^\+?\d{1,15}$/.test(v) ? Number(v) : null; }, artist = ask.get('artist');
    const { results, ...found } = search.find({
      text: line(ask.get('q'), 200), feelings: [...new Set(ask.getAll('feeling').filter(f => has(FEELINGS, f)))], size: known('size', SIZES), max: number('max'), kind: known('kind', KINDS), color: known('color', COLORS),
      artistId: artist && this.#by(artist).length ? artist : null, available: ask.get('available') === '1', sort: known('sort', { best: 1, new: 1, 'price-up': 1, 'price-down': 1 }) ?? 'best', page: Math.min(100_000, Math.max(1, number('page') ?? 1)),
    });
    return { ...found, results: results.map(r => ({ work: works.get(r.id)!, why: r.why })) };
  }
  work(id: string) {
    const { works, search } = this.#live(), work = works.get(id);
    if (!work) throw missing('This work');
    const more = this.#by(work.artistId).filter(w => w.id !== id).slice(0, 4), shown = new Set([id, ...more.map(w => w.id)]);
    return { work, artist: this.#artist(work.artistId), more, alike: search.alike(id, 4 + shown.size).filter(i => !shown.has(i)).slice(0, 4).map(i => works.get(i)!) };
  }
  artists() {
    return { artists: this.#state.artists.filter(a => a.active).sort(byName).map(a => { const own = this.#by(a.id); return { ...a, live: own.length, images: own.slice(0, 3).map(w => w.image) }; }) };
  }
  artistPage(id: string) { const artist = this.#artist(id); if (!artist.active) throw missing('This artist'); return { artist, works: this.#by(id) }; }

  // What the orders ask

  /** What each sku costs and how many there are. Only what is on sale now. */
  items(skus: string[]): Map<string, Item> {
    const wanted = new Set(skus);
    return new Map([...this.#live().works.values()].flatMap(w => w.choices.filter(c => wanted.has(c.sku)).map(c =>
      [c.sku, { sku: c.sku, workId: w.id, title: w.title, label: c.label, image: w.image, artistId: w.artistId, artistName: w.artistName, price: c.price, stock: c.stock }])));
  }
  /** Moves stock for a sale (-1), or back again (1). */
  move(lines: BasketLine[], way: 1 | -1) { for (const l of lines) for (const w of this.#state.works) for (const c of w.choices) if (c.sku === l.sku) c.stock += way * l.qty; }

  // The studio

  own(artistId: string) { return this.#state.works.filter(w => w.artistId === artistId).map(this.#shown); }
  #mine(artistId: string, id: string) { const w = this.#state.works.find(x => x.id === id && x.artistId === artistId); if (!w) throw missing('This work'); return w; }
  #latest(artistId: string, id: string, version: unknown) { const w = this.#mine(artistId, id); if (whole(version) !== w.version) throw changed(); return w; }
  ownWork(artistId: string, id: string) { return this.#shown(this.#mine(artistId, id)); }

  add(artistId: string, g: Given) {
    const fields = this.#checked(artistId, g, []), id = free(slug(fields.title, 34, 'work'), t => this.#state.works.some(w => w.id === t));
    const work: SavedWork = { ...fields, id, artistId, state: 'draft', publishedAt: null, version: 1 };
    this.#state.works.unshift(work);
    this.#name(work);
    return this.#shown(work);
  }
  change(artistId: string, id: string, g: Given) {
    const work = this.#latest(artistId, id, g.version), before = work.choices, next = { ...work, ...this.#checked(artistId, g, before) };
    if (work.state === 'live') ready(next);
    const lost = before.find(c => !next.choices.some(n => n.sku === c.sku) && this.#ordered(c.sku));
    if (lost) throw conflict('ordered', `“${lost.label}” has been ordered, so it can't be removed. Keep it and set its stock to 0 instead.`);
    Object.assign(work, next, { version: work.version + 1 });
    this.#name(work);
    return this.#shown(work);
  }
  setState(artistId: string, id: string, g: Given) {
    const state = text(g.state);
    if (!has(STATES, state)) throw bad('Choose draft, live or hidden.');
    const work = this.#latest(artistId, id, g.version);
    if (state === 'live') { ready(work); work.publishedAt ??= this.#room.now(); }
    work.state = state; work.version++;
    return this.#shown(work);
  }
  /** Relative, so it can neither undo a sale nor go below zero. */
  stock(artistId: string, g: Given) {
    const sku = text(g.sku), by = whole(g.change), work = this.#state.works.find(w => w.artistId === artistId && w.choices.some(c => c.sku === sku)), choice = work?.choices.find(c => c.sku === sku);
    if (!by || Math.abs(by) > MOST_STOCK) throw bad(`Give a change between 1 and ${MOST_STOCK}, up or down.`);
    if (!work || !choice) throw missing('This choice');
    const next = choice.stock + by;
    if (next < 0) throw conflict('too_few', `There ${choice.stock === 1 ? 'is' : 'are'} only ${choice.stock} left. Load the work again to see the latest.`);
    if (choice.edition !== null && next > choice.edition) throw conflict('too_many', `That is more than the edition of ${choice.edition}.`);
    if (next > MOST_STOCK) throw conflict('too_many', `Stock can go up to ${MOST_STOCK}.`);
    choice.stock = next;
    return this.#shown(work);
  }

  /** An order that was never paid doesn't count, once it is over. */
  #ordered(sku: string) { return this.#state.orders.some(o => (o.paidAt !== null || o.state === 'waiting') && o.parcels.some(p => p.lines.some(l => l.sku === sku))); }
  /** Gives every new choice its sku. */
  #name(work: SavedWork) {
    const taken = new Set(this.#state.works.flatMap(w => w.choices.map(c => c.sku)));
    for (const c of work.choices) if (!c.sku) { c.sku = free(`${work.id}-${slug(c.label, 16, 'choice')}`, t => taken.has(t)); taken.add(c.sku); }
  }

  /** @param had the choices it has now */
  #checked(artistId: string, g: Given, had: Choice[]) {
    const check = new Check(), title = check.line('title', g.title, 120), kind = text(g.kind);
    check.need(title !== '', 'title', 'Give the work a title.');
    check.need(has(KINDS, kind), 'kind', 'Choose what kind of work it is.');
    const medium = check.line('medium', g.medium, 120), thisYear = new Date(this.#room.now()).getFullYear();
    const year = check.number('year', whole(g.year) ?? thisYear, 1900, thisYear + 1, 'Give the year it was made, from 1900 on.');
    const words = check.block('words', g.words, 2000), alt = check.line('alt', g.alt, 300);
    const feelings = check.someOf('feelings', g.feelings, FEELINGS, 'Choose feelings from the list.'), colors = check.someOf('colors', g.colors, COLORS, 'Choose colors from the list.');
    const subjects = [...new Set((list(g.subjects) ?? []).map(s => check.line('subjects', s, 40).toLowerCase()).filter(Boolean))];
    check.need(subjects.length <= 12, 'subjects', 'Keep this to 12 subjects.');
    const choices = this.#choices(check, list(g.choices) ?? [], had);
    // Without its own size, a work is as big as the first way to buy it.
    const given = { width: whole(g.width), height: whole(g.height) }, sized = given.width || given.height;
    const width = sized ? side(check, 'width', given.width) : choices[0]?.width ?? 0, height = sized ? side(check, 'height', given.height) : choices[0]?.height ?? 0;
    const image = check.line('image', g.image, 120);
    check.need(!image || this.#pictures.mayUse(artistId, image), 'image', "Upload this picture again. It isn't one of yours.");
    check.done();
    return { title, kind: kind as Work['kind'], medium, year, words, image, alt, width, height, feelings, colors, subjects, choices };
  }
  #choices(check: Check, given: unknown[], had: Choice[]): Choice[] {
    if (given.length > 20) { check.need(false, 'choices', 'Keep this to 20 ways to buy it.'); return []; }
    const seen = new Set<string>();
    return given.flatMap((one, i): Choice[] => {
      const c = part(one), at = `choices.${i}.`;
      if (!c) { check.need(false, 'choices', 'Fill in each way to buy it.'); return []; }
      const label = check.line(`${at}label`, c.label, 60);
      check.need(label !== '', `${at}label`, 'Give this choice a name, such as Original.');
      const price = check.number(`${at}price`, whole(c.price), 1, MOST_PRICE, 'Give a price above zero, up to 1,000,000.');
      const width = side(check, `${at}width`, whole(c.width)), height = side(check, `${at}height`, whole(c.height)), edition = whole(c.edition);
      if (edition !== null) check.number(`${at}edition`, edition, 1, MOST_STOCK, `Give an edition from 1 to ${MOST_STOCK}, or leave it empty.`);
      // A new work has no skus yet, so any it came with are left out and new ones made.
      const sku = had.length ? text(c.sku) ?? '' : '', before = had.find(h => h.sku === sku);
      check.need(!sku || (before !== undefined && !seen.has(sku)), `${at}sku`, 'This choice is no longer there. Load the work again.');
      seen.add(sku);
      // For a choice that is already there, the stock sent along may be older than the last sale. Only stock() changes it.
      const stock = before ? before.stock : check.number(`${at}stock`, whole(c.stock), 0, MOST_STOCK, `Give how many there are, from 0 to ${MOST_STOCK}.`);
      check.need(edition === null || stock <= edition, `${at}edition`, `The edition can't be smaller than the ${stock} in stock.`);
      return [{ sku, label, width, height, price, stock, edition }];
    });
  }

  // Pages of artists, and who may sign in

  page(artistId: string) { return this.#artist(artistId); }
  changePage(artistId: string, g: Given) {
    const artist = this.#latestArtist(artistId, g.version), check = new Check(), name = nameOf(check, g.name);
    const next = { name, place: check.line('place', g.place, 80), line: check.line('line', g.line, 160), story: check.block('story', g.story, 5000) };
    check.done();
    return Object.assign(artist, next, { version: artist.version + 1 });
  }
  officeArtists(): { artists: OfficeArtist[] } {
    return { artists: [...this.#state.artists].sort(byName).map(a => ({ ...a, people: this.#state.people.filter(p => p.artistId === a.id).map(p => p.email).sort(), live: this.#by(a.id).length })) };
  }
  addArtist(g: Given) {
    const check = new Check(), name = nameOf(check, g.name), place = check.line('place', g.place, 80), emails = emailsOf(check, g.people);
    check.done();
    const artist: Artist = { id: free(slug(name, 40, 'artist'), t => this.#state.artists.some(a => a.id === t)), name, place, line: '', story: '', active: true, version: 1 };
    this.#state.artists.push(artist);
    this.#setPeople(artist, emails);
    return artist;
  }
  changeArtist(id: string, g: Given) {
    const artist = this.#latestArtist(id, g.version), check = new Check(), name = nameOf(check, g.name), place = check.line('place', g.place, 80), active = flag(g.active);
    check.need(active !== null, 'active', 'Choose whether this artist is open.');
    const emails = emailsOf(check, g.people);
    check.done();
    Object.assign(artist, { name, place, active, version: artist.version + 1 });
    this.#setPeople(artist, emails);
    return artist;
  }
  #latestArtist(id: string, version: unknown) { const a = this.#artist(id); if (whole(version) !== a.version) throw changed(); return a; }
  #setPeople(artist: Artist, emails: string[]) {
    const people = this.#state.people.filter(p => p.artistId !== artist.id || emails.includes(p.email)), check = new Check();
    for (const email of emails) {
      const known = people.find(p => p.email === email);
      // An address opens one studio only, and never both a studio and the office.
      check.need(!known || known.artistId === artist.id, 'people', `${email} already signs in somewhere else here. Use another address.`);
      if (!known) people.push({ email, name: artist.name, role: 'artist', artistId: artist.id });
    }
    check.done();
    this.#state.people = people;
  }
}

const side = (check: Check, field: string, v: number | null) => check.number(field, v, 1, 10_000, 'Give a size above zero, up to 10 meters.');
function nameOf(check: Check, given: unknown) { const name = check.line('name', given, 80); check.need(name !== '', 'name', "Give the artist's name."); return name; }
function emailsOf(check: Check, given: unknown) {
  const all = list(given);
  check.need(all !== null, 'people', 'Say who may sign in, or send an empty list.');
  const emails = [...new Set((all ?? []).map(e => line(e, 300).toLowerCase()).filter(Boolean))];
  for (const e of emails) check.need(isEmail(e), 'people', `“${line(e, 60)}” isn't an email address. Check it for typos.`);
  check.need(emails.length <= 5, 'people', 'Up to 5 people can sign in for one artist.');
  return emails;
}
/** What a buyer needs to see before a work can be on the wall. */
function ready(w: SavedWork) {
  const check = new Check();
  check.need(w.image !== '', 'image', 'Add a picture of the work.');
  check.need(w.alt !== '', 'alt', "Describe the picture for people who can't see it.");
  check.need(w.words !== '', 'words', 'Say a few words about the work.');
  check.need(w.choices.length > 0, 'choices', 'Add at least one way to buy it, with a price.');
  check.done();
}
