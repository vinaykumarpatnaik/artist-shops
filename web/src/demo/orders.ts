import { formatMoney } from '../shared/money.ts';
import type { Address, BasketLine, Customer, Day, DeliveryWay, OfficeSales, Order, Page, Parcel, ParcelState, Quote, Step, StudioParcel, StudioSales } from '../shared/types.ts';
import { bad, block, Check, conflict, isEmail, line, list, missing, part, Refusal, text, unreadable, whole, type Given } from './check.ts';
import type { Gallery } from './gallery.ts';
import { portion, price, sum } from './pricing.ts';
import { GALLERY_FEE, SETTINGS } from './settings.ts';
import type { Room, SavedOrder, SavedParcel } from './state.ts';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE, PAGE = 25, DAYS = 30;
/** What an artist can do, from which states, and where it leads. A step that is not here can't happen. */
const STEPS: Record<Step, { to: ParcelState; from: ParcelState[] }> = {
  cancel: { to: 'cancelled', from: ['waiting', 'new', 'packed'] }, pack: { to: 'packed', from: ['new'] }, send: { to: 'sent', from: ['packed'] },
  deliver: { to: 'delivered', from: ['sent'] }, return: { to: 'returned', from: ['sent', 'delivered'] },
};
const SAID: Record<ParcelState, string> = { waiting: 'waiting for payment', new: 'ready to pack', packed: 'packed', sent: 'on its way', delivered: 'delivered', cancelled: 'cancelled', returned: 'returned' };
const NOBODY: Customer = { name: '', email: '', note: '', address: null };

const isClosed = (p: SavedParcel) => ['delivered', 'cancelled', 'returned'].includes(p.state);
const left = (p: SavedParcel) => p.total - p.refunded;
const earns = (p: SavedParcel) => Math.max(0, p.goods + p.delivery - p.fee - p.refunded);
/** Parcels an artist has already cancelled don't stand in the way of cancelling the rest. */
const canCancel = (o: SavedOrder) => o.state !== 'cancelled' && o.parcels.every(p => ['waiting', 'new', 'cancelled'].includes(p.state));
const wrongStep = (message: string) => conflict('wrong_step', message);
const wayOf = (id: string | null) => SETTINGS.delivery.find(d => d.id === id) ?? null;

// Order numbers: no I, L, O or U, so one can be read aloud.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const secure = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))];
const newNumber = (random: (n: number) => number[]) => random(10).map(b => LETTERS[b % 32]).join('').replace(/^.{5}/, '$&-');
/** Reads what people really type: lower case, no dash, and the letters that look like digits. */
export function readNumber(typed: string | null) {
  const t = (typed ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(t) ? `${t.slice(0, 5)}-${t.slice(5)}` : null;
}

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: SETTINGS.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
/** A day such as 2026-03-04, in the gallery's own time zone. */
const dayOf = (at: number) => { const p = Object.fromEntries(dayFormat.formatToParts(at).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };

function readLines(given: unknown): BasketLine[] {
  const all = new Map<string, number>(), lines = list(given) ?? [];
  if (lines.length > 100) throw bad('There are too many different things in the basket. Remove some to go on.');
  for (const one of lines) {
    const l = part(one), sku = text(l?.sku), qty = whole(l?.qty);
    if (sku === null || qty === null || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(sku) || qty < 1 || qty > 999) throw bad('Something in the basket could not be read. Remove it and add it again.');
    all.set(sku, Math.min((all.get(sku) ?? 0) + qty, 999));
  }
  return [...all].map(([sku, qty]) => ({ sku, qty }));
}
function readCustomer(given: Given | null, needsAddress: boolean): Customer {
  const check = new Check(), name = line(given?.name, 100), email = line(given?.email, 255).toLowerCase();
  check.need(name !== '', 'name', 'Enter your name.');
  check.need(isEmail(email), 'email', 'Enter an email address, like name@example.com.');
  let address: Address | null = null;
  // An address nobody asked for is not kept.
  if (needsAddress) {
    const a = part(given?.address);
    address = { street: line(a?.street, 120), more: line(a?.more, 120), city: line(a?.city, 80), region: line(a?.region, 80), postcode: line(a?.postcode, 16), country: line(a?.country, 20).toUpperCase() };
    check.need(address.street !== '', 'street', 'Enter the street and number.');
    check.need(address.city !== '', 'city', 'Enter the town or city.');
    check.need(address.postcode !== '', 'postcode', 'Enter the ZIP code or postcode.');
    check.need(SETTINGS.countries.includes(address.country), 'country', 'Choose a country from the list.');
  }
  check.done();
  return { name, email, note: block(given?.note, 500), address };
}

/** Checkout and everything that happens to a parcel after it, as services/orders does it. */
export class Orders {
  readonly #room: Room; readonly #gallery: Gallery;
  constructor(room: Room, gallery: Gallery) { this.#room = room; this.#gallery = gallery; }
  get #all() { return this.#room.state.orders; }

  // Checkout

  quote(g: Given): Quote { return this.#price(readLines(g.lines), wayOf(text(g.delivery))); }
  #price(lines: BasketLine[], way: DeliveryWay | null) { return price(lines, this.#gallery.items(lines.map(l => l.sku)), way, SETTINGS); }

  /** The same key with the same content gives the same order. A refusal leaves no trace, because the caller then takes everything back. */
  place(g: Given) {
    const key = text(g.key), lines = readLines(g.lines), way = wayOf(text(g.delivery)), pay = text(g.pay), total = whole(g.total);
    if (!key || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) throw unreadable();
    if (!lines.length) throw bad('Your basket is empty. Add something first.');
    if (!way) throw bad('Choose how you want to get your order.');
    if (pay !== 'approve' && pay !== 'decline' && pay !== 'ask') throw bad('Choose how the practice payment should go.');
    if (total === null || total < 0) throw bad('The total could not be read. Open your basket again.');
    const customer = readCustomer(part(g.customer), way.address), mark = JSON.stringify([lines, way.id, customer, total, pay]), { checkouts } = this.#room.state;
    const first = Object.hasOwn(checkouts, key) ? checkouts[key] : undefined;
    if (first && first.mark !== mark) throw conflict('key_used', 'This checkout was already used for another order. Open your basket and check out again.');
    if (first) return this.#placed(this.#order(first.order));

    const quote = this.#price(lines, way);
    if (quote.problems.length || quote.total !== total) throw new Refusal(409, 'changed', 'Something in your basket changed. Check it and order again.', { quote });
    if (pay === 'decline') throw new Refusal(402, 'declined', 'The payment was declined and nothing was charged. Choose another way to pay and try again.');
    const order = this.write(quote, customer, way);
    checkouts[key] = { order: order.id, mark };
    if (pay === 'ask') order.needsConfirm = true; else this.approve(order);
    return this.#placed(order);
  }
  #placed(order: SavedOrder) { return { order: this.#forBuyer(order), access: order.access }; }

  /** Takes the stock and writes the order down, not paid yet. */
  write(quote: Quote, customer: Customer, way: DeliveryWay, random = secure): SavedOrder {
    let id = newNumber(random);
    while (this.#all.some(o => o.id === id)) id = newNumber(random);
    const now = this.#room.now();
    const parcels = quote.parcels.map((p, i): SavedParcel => ({
      id: `${id}-${i + 1}`, artistId: p.artistId, artistName: p.artistName, state: 'waiting', version: 1, lines: p.lines, goods: p.goods, delivery: p.delivery, tax: p.tax, total: p.total,
      fee: portion(p.goods, GALLERY_FEE), refunded: 0, tracking: '', events: [{ at: now, what: 'Ordered', note: '' }],
    }));
    const order: SavedOrder = {
      id, access: secure(24).map(b => b.toString(16).padStart(2, '0')).join(''), state: 'waiting', placedAt: now, expiresAt: now + 30 * MINUTE, paidAt: null, needsConfirm: false, customer, forgotten: false,
      deliveryId: way.id, deliveryName: way.name, currency: quote.currency, parcels,
    };
    this.#gallery.move(parcels.flatMap(p => p.lines), -1);
    this.#all.push(order);
    return order;
  }

  approve(o: SavedOrder) {
    o.paidAt = this.#room.now(); o.needsConfirm = false;
    for (const p of o.parcels) {
      if (p.state === 'waiting') { this.#move(p, 'new', 0, 'Paid'); o.state = 'paid'; }
      // Cancelled before the payment, so this part of the money goes straight back.
      else this.#move(p, p.state, left(p), 'Refunded', 'The payment came after this was cancelled, so it was given back.');
    }
  }

  /** Lets go of orders that nobody paid for in time. True when there were any. */
  expire() {
    const late = this.#all.filter(o => o.state === 'waiting' && o.expiresAt <= this.#room.now());
    late.forEach(o => this.#cancelAll(o, 'It was not paid within 30 minutes. Nothing was charged.'));
    return late.length > 0;
  }

  // The buyer

  #order(id: string | null) { const o = this.#all.find(x => x.id === id); if (!o) throw missing('That order'); return o; }
  /** A wrong key and a missing order can't be told apart. */
  open(id: string, access: string | null) { const o = this.#order(readNumber(id)); if (o.access !== access) throw missing('That order'); return o; }
  seen(o: SavedOrder) { return { order: this.#forBuyer(o) }; }

  find(g: Given) {
    const id = readNumber(text(g.number)), email = line(g.email, 255).toLowerCase(), o = this.#all.find(x => x.id === id && !x.forgotten && email !== '' && x.customer.email === email);
    if (!o) throw new Refusal(404, 'not_found', 'No order has that number and that email address. Check both and try again.');
    return { id: o.id, access: o.access };
  }
  confirm(o: SavedOrder, accept: boolean | null) {
    if (accept === null) throw bad('Say whether to pay or not.');
    if (accept && o.state === 'paid') return;
    if (o.state !== 'waiting' || !o.needsConfirm) throw wrongStep(o.state === 'cancelled' ? "This order is cancelled, so it can't be paid anymore." : "This order isn't waiting for your answer.");
    if (accept) this.approve(o); else this.#cancelAll(o, 'The payment was declined. Nothing was charged.');
  }
  cancel(o: SavedOrder) {
    if (!canCancel(o)) throw wrongStep(o.state === 'cancelled' ? 'This order is already cancelled.' : "This order is already being packed, so it can't be cancelled here.");
    this.#cancelAll(o, 'Cancelled by the buyer.');
  }
  forget(o: SavedOrder) {
    if (o.forgotten) return;
    if (!o.parcels.every(isClosed)) throw wrongStep('Your details are still needed to deliver this order. You can erase them once every parcel is delivered or cancelled.');
    // A tracking number leads to an address, so it goes too.
    o.forgotten = true; o.customer = NOBODY; o.parcels.forEach(p => { p.tracking = ''; });
    for (const c of Object.values(this.#room.state.checkouts)) if (c.order === o.id) c.mark = null;
  }

  // The artist and the owner

  /** `artistId` is null for the owner. A parcel of someone else looks like one that does not exist. */
  #parcel(id: string, artistId: string | null): [SavedOrder, SavedParcel] {
    for (const o of this.#all) for (const p of o.parcels) if (p.id === id && (artistId === null || p.artistId === artistId)) return [o, p];
    throw missing('That parcel');
  }
  #latest(id: string, artistId: string | null, version: number) {
    const found = this.#parcel(id, artistId);
    if (found[1].version !== version) throw conflict('changed', 'This parcel changed while you had it open. Open it again to see how it is now.');
    return found;
  }
  step(artistId: string, id: string, g: Given) {
    const step = text(g.step), version = whole(g.version), restock = g.restock !== false;
    if (step === null || !Object.hasOwn(STEPS, step) || version === null) throw unreadable();
    const [o, p] = this.#latest(id, artistId, version), { to, from } = STEPS[step as Step];
    if (!from.includes(p.state)) throw wrongStep(`This parcel is ${SAID[p.state]} now, so that is no longer possible.`);
    switch (step as Step) {
      case 'pack': this.#move(p, to, 0, 'Packed'); break;
      case 'send': p.tracking = o.forgotten ? '' : line(g.tracking, 100); this.#move(p, to, 0, 'Sent'); break;
      case 'deliver': this.#move(p, to, 0, 'Delivered'); break;
      case 'cancel': this.#cancel(o, p, 'Cancelled by the artist.', 'Cancelled by the artist. Nothing was charged.'); break;
      case 'return': this.#move(p, to, left(p), 'Returned', 'The payment was given back.'); if (restock) this.#gallery.move(p.lines, 1);
    }
    this.#finish(o);
    return { parcel: this.#forArtist(o, p) };
  }
  refund(artistId: string | null, id: string, g: Given) {
    const amount = whole(g.amount), version = whole(g.version);
    if (amount === null || version === null) throw unreadable();
    const [o, p] = this.#latest(id, artistId, version), check = new Check(), money = (n: number) => formatMoney(n, o.currency, SETTINGS.locale);
    if (o.paidAt === null) throw wrongStep('This parcel was not paid for, so there is nothing to give back.');
    if (left(p) === 0) throw wrongStep('Everything for this parcel was already given back.');
    check.number('amount', amount, 1, left(p), `Enter an amount above zero, up to ${money(left(p))}.`);
    check.done();
    this.#move(p, p.state, amount, 'Refunded', `${money(amount)} given back by the ${artistId === null ? 'gallery' : 'artist'}.`);
    return { parcel: this.#forArtist(o, p) };
  }

  parcel(artistId: string, id: string) { return { parcel: this.#forArtist(...this.#parcel(id, artistId)) }; }
  parcels(artistId: string, state: string | null, before: string | null): Page<StudioParcel> {
    const known = state && Object.hasOwn(SAID, state) ? state : null;
    return page(this.#all.flatMap(o => o.parcels.filter(p => p.artistId === artistId && (!known || p.state === known)).map(p => this.#forArtist(o, p))), before);
  }
  orders(q: string, before: string | null): Page<Order> {
    const number = readNumber(q), like = q.toLowerCase();
    return page(this.#all.filter(o => !q || o.id === number || [o.customer.name, o.customer.email, o.id, ...o.parcels.map(p => p.artistName)].some(t => t.toLowerCase().includes(like))).map(o => this.#forBuyer(o)), before);
  }
  order(id: string) { return this.seen(this.#order(readNumber(id))); }

  // Sales. Cancelled and returned parcels count nowhere, and money given back is taken off the day of the sale.

  studioSales(artistId: string): StudioSales {
    const { days, made } = this.#days(artistId, earns);
    return { toSend: this.#toSend(artistId).length, earned30: made, orders30: sum(days, d => d.orders), days };
  }
  officeSales(): OfficeSales {
    const { days, made, fees } = this.#days(null, left), late = this.#toSend(null).filter(([o]) => o.paidAt! < this.#room.now() - 3 * DAY).sort(([a], [b]) => a.paidAt! - b.paidAt!);
    return { today: days.at(-1)!.total, sold30: made, fees30: fees, orders30: sum(days, d => d.orders), toSend: this.#toSend(null).length, late: late.slice(0, 50).map(([o, p]) => this.#forArtist(o, p)), days };
  }
  #with(artistId: string | null, states: ParcelState[]) {
    return this.#all.flatMap(o => o.parcels.filter(p => (artistId === null || p.artistId === artistId) && states.includes(p.state)).map((p): [SavedOrder, SavedParcel] => [o, p]));
  }
  #toSend(artistId: string | null) { return this.#with(artistId, ['new', 'packed']); }
  /** Every day is there, also the quiet ones, oldest first. */
  #days(artistId: string | null, of: (p: SavedParcel) => number) {
    const today = Date.parse(dayOf(this.#room.now())), rows = new Map<string, { orders: Set<string>; total: number }>();
    for (let i = DAYS - 1; i >= 0; i--) rows.set(new Date(today - i * DAY).toISOString().slice(0, 10), { orders: new Set(), total: 0 });
    let made = 0, fees = 0;
    for (const [o, p] of this.#with(artistId, ['new', 'packed', 'sent', 'delivered'])) {
      const row = rows.get(dayOf(o.placedAt));
      if (!row) continue;
      row.orders.add(o.id); row.total += of(p); made += of(p); fees += p.fee;
    }
    return { days: [...rows].map(([day, r]): Day => ({ day, orders: r.orders.size, total: r.total })), made, fees };
  }

  // Shared

  #cancelAll(o: SavedOrder, why: string) { for (const p of o.parcels) if (!isClosed(p)) this.#cancel(o, p, why, why); this.#finish(o); }
  #cancel(o: SavedOrder, p: SavedParcel, paid: string, unpaid: string) {
    if (o.paidAt === null) this.#move(p, 'cancelled', 0, 'Cancelled', unpaid); else this.#move(p, 'cancelled', left(p), 'Cancelled', `${paid} The payment was given back.`);
    this.#gallery.move(p.lines, 1);
  }
  #move(p: SavedParcel, to: ParcelState, back: number, what: string, note = '') { p.state = to; p.refunded += back; p.version++; p.events.push({ at: this.#room.now(), what, note }); }
  /** Brings the order in line with its parcels. */
  #finish(o: SavedOrder) { if (o.parcels.every(p => p.state === 'cancelled')) { o.state = 'cancelled'; o.needsConfirm = false; } }

  #forBuyer(o: SavedOrder): Order {
    const { access: _, expiresAt, paidAt: _paid, parcels, ...rest } = o, can: Order['can'] = [], of = (what: (p: SavedParcel) => number) => sum(parcels, what), asks = o.state === 'waiting' && o.needsConfirm;
    if (asks && this.#room.now() < expiresAt) can.push('confirm');
    if (canCancel(o)) can.push('cancel');
    if (parcels.every(isClosed) && !o.forgotten) can.push('forget');
    return {
      ...rest, needsConfirm: asks, can, goods: of(p => p.goods), delivery: of(p => p.delivery), tax: of(p => p.tax), total: of(p => p.total), refunded: of(p => p.refunded),
      // The steps of a parcel belong to its artist, and so does what they earn.
      parcels: parcels.map(({ fee: _fee, ...p }): Parcel => ({ ...p, orderId: o.id, placedAt: o.placedAt, can: [] })),
    };
  }
  /** What an artist sees. There is no email address here on purpose. */
  #forArtist(o: SavedOrder, p: SavedParcel): StudioParcel {
    const { name, note, address } = o.customer;
    return {
      ...p, orderId: o.id, placedAt: o.placedAt, can: (Object.keys(STEPS) as Step[]).filter(s => STEPS[s].from.includes(p.state)), earns: earns(p),
      customer: { name, note, address }, deliveryName: o.deliveryName, forgotten: o.forgotten,
    };
  }
}

/** Newest first. `next` holds the time and id of the last row shown, so new orders never shift a page. */
function page<T extends { id: string; placedAt: number }>(all: T[], before: string | null): Page<T> {
  const m = /^(\d{1,15})\.([0-9A-Z-]{11,15})$/.exec(before ?? '');
  if (before && !m) throw bad('That page could not be read. Start again from the first one.');
  const after = (a: { id: string; placedAt: number }, b: { id: string; placedAt: number }) => b.placedAt - a.placedAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  const rest = all.sort(after).filter(x => !m || after(x, { placedAt: Number(m[1]), id: m[2]! }) > 0), items = rest.slice(0, PAGE), last = items.at(-1);
  return { items, next: rest.length > PAGE && last ? `${last.placedAt}.${last.id}` : null };
}
