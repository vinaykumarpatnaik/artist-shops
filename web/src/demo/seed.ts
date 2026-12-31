import type { Address, Customer } from '../shared/types.ts';
import { Gallery } from './gallery.ts';
import { Orders } from './orders.ts';
import { Pictures } from './pictures.ts';
import { price } from './pricing.ts';
import { SETTINGS } from './settings.ts';
import type { Room, SavedOrder, State } from './state.ts';

const DAY = 24 * 60 * 60_000;

/** Invented people on invented streets. */
const BUYERS: [name: string, street: string, more: string, city: string, region: string, postcode: string, country: string][] = [
  ['Odalys Prentiss', '18 Lantern Row', '', 'Portland', 'OR', '97205', 'US'], ['Bram Okonjo', '402 Tern Hollow Road', 'Apartment 3', 'Duluth', 'MN', '55802', 'US'],
  ['Linnea Castellow', '7 Quince Steps', '', 'Asheville', 'NC', '28801', 'US'], ['Tobiah Marsh', '61 Gravel Orchard Lane', '', 'Burlington', 'VT', '05401', 'US'],
  ['Ximena Fairholt', '233 Copper Kettle Street', 'Unit 12', 'Santa Fe', 'NM', '87501', 'US'], ['Rafferty Quillon', '9 Old Ferry Bend', '', 'Halifax', 'NS', 'B3H 1A1', 'CA'],
  ['Anneke Dubose', '1540 Sparrowgate Avenue', '', 'Madison', 'WI', '53703', 'US'], ['Corwin Adebayo', '27 Milkweed Terrace', 'Rear house', 'Oakland', 'CA', '94607', 'US'],
  ['Maribel Stroud', '88 Tin Whistle Way', '', 'Providence', 'RI', '02903', 'US'], ['Ignatius Vell', '310 Lower Bramble Road', '', 'Boise', 'ID', '83702', 'US'],
  ['Priyanka Lindqvist', '45 Saltbox Lane', 'Floor 2', 'Seattle', 'WA', '98103', 'US'], ['Desmond Arkwell', '12 Paper Mill Close', '', 'Guelph', 'ON', 'N1H 2A1', 'CA'],
];

interface Past { ago: number; who: number; way?: 'express' | 'collect'; skus: string; ends: string; note?: string; refund?: number }
/**
 * What happened before the visitor came: how many days ago, who, what, and how each parcel stands now, one word for each artist.
 * Originals are here only when demo.json has them sold, or when the order was called off and the work is back on the wall.
 */
export const PAST: Past[] = [
  { ago: 0.1, who: 0, skus: 'PULL-01-P', ends: 'new', note: 'It is a present, so please leave the price out of the parcel.' },
  { ago: 0.35, who: 1, way: 'express', skus: 'HERON-01-P QUARRY-01-S', ends: 'new new' },
  { ago: 0.9, who: 2, skus: 'SLACK-01-S*2', ends: 'new' },
  { ago: 1.2, who: 3, way: 'collect', skus: 'TOMATO-01-P', ends: 'new', note: 'Any afternoon after four works for me.' },
  { ago: 1.7, who: 4, skus: 'DAHLIA-01-S MOON-01-S', ends: 'packed' },
  { ago: 2.2, who: 5, skus: 'SLACK-01-L NAP-01-P', ends: 'packed new' },
  { ago: 2.9, who: 6, way: 'express', skus: 'WHALE-01-S*2', ends: 'sent' },
  { ago: 4.2, who: 7, skus: 'HILLS-01-P', ends: 'new', note: 'The bell is broken. Please knock.' },
  { ago: 4.7, who: 8, skus: 'STAIR-01-P LANE-01-P', ends: 'sent packed' },
  { ago: 5.4, who: 9, way: 'collect', skus: 'POOLS-01-P', ends: 'sent' },
  { ago: 6.3, who: 10, skus: 'KITCHEN-01-S FENNEL-01-C*4', ends: 'sent sent' },
  { ago: 7.6, who: 11, skus: 'PULL-01-O', ends: 'cancelled' },
  { ago: 8.8, who: 4, way: 'express', skus: 'SLACK-01-O', ends: 'delivered', note: 'We saved a whole wall for this one.' },
  { ago: 9.9, who: 2, skus: 'NAP-01-P*2', ends: 'delivered' },
  { ago: 11.2, who: 8, skus: 'DAHLIA-01-L', ends: 'delivered' },
  { ago: 12.5, who: 0, skus: 'BATH-01-P LAMP-01-P', ends: 'delivered', refund: 1500 },
  { ago: 14.1, who: 3, skus: 'WHALE-01-L PEARS-01-P', ends: 'delivered' },
  { ago: 15.3, who: 10, skus: 'QUARRY-01-L', ends: 'delivered' },
  { ago: 16.8, who: 6, skus: 'EMBER-01-O', ends: 'returned' },
  { ago: 18.2, who: 9, way: 'collect', skus: 'REDLINE-01-P SLACK-01-S', ends: 'delivered' },
  { ago: 19.6, who: 1, skus: 'KITCHEN-01-O', ends: 'delivered' },
  { ago: 21.4, who: 5, skus: 'FENNEL-01-P MOON-01-L', ends: 'delivered' },
  { ago: 23.1, who: 7, skus: 'WHALE-01-O TOMATO-01-P', ends: 'delivered' },
  { ago: 25.7, who: 11, skus: 'LANE-01-P HILLS-01-P NAP-01-P', ends: 'delivered delivered' },
  { ago: 28.3, who: 3, skus: 'PULL-01-P POOLS-01-P*2', ends: 'delivered' },
];

/** The same orders every time, only the dates move with today. They run through the real steps, on a copy of the shelves. */
export function pastOrders(from: State, now: number): SavedOrder[] {
  let at = now, turn = 0x2f6e2b1;
  // Plain and repeatable. Numbers of real orders come from the browser's secure source.
  const random = (n: number) => Array.from({ length: n }, () => { turn = (Math.imul(turn, 48271) >>> 0) % 0x7fffffff; return turn >>> 8; });
  const room: Room = { state: structuredClone({ ...from, orders: [] }), now: () => at, changes: 0 }, gallery = new Gallery(room, new Pictures({ get: () => null, set() {}, clear() {} })), orders = new Orders(room, gallery);

  for (const { ago, who, way: wayId = 'post', skus, ends, note = '', refund } of [...PAST].reverse()) {
    const placed = now - ago * DAY, later = (days: number, share: number) => { at = Math.round(placed + Math.min(days, ago * share) * DAY); };
    const [name, street, more, city, region, postcode, country] = BUYERS[who]!, way = SETTINGS.delivery.find(d => d.id === wayId)!;
    const address: Address | null = way.address ? { street, more, city, region, postcode, country } : null, customer: Customer = { name, email: `${name.toLowerCase().replace(' ', '.')}@example.com`, note, address };
    const lines = skus.split(' ').map(s => { const [sku = '', qty = '1'] = s.split('*'); return { sku, qty: Number(qty) }; });
    // These pieces left the shelves before demo.json was counted, so what is left doesn't matter here.
    const items = new Map([...gallery.items(lines.map(l => l.sku))].map(([sku, i]) => [sku, { ...i, stock: 99 }]));

    later(0, 0);
    const order = orders.write(price(lines, items, way, SETTINGS), customer, way, random);
    orders.approve(order);
    if (ends === 'cancelled') { later(0.2, 0.1); orders.cancel(order); continue; }
    order.parcels.forEach((p, i) => {
      const end = ends.split(' ')[i] ?? 'delivered', reached = ['new', 'packed', 'sent', 'delivered', 'returned'].indexOf(end), step = (step: string, extra = {}) => orders.step(p.artistId, p.id, { step, version: p.version, ...extra });
      if (reached >= 1) { later(0.8 + i / 4, 0.5); step('pack'); }
      if (reached >= 2) { later(1.1 + i / 4, 0.6); step('send', way.address ? { tracking: `DEMO ${p.id.slice(0, 5)} ${i + 1}` } : {}); }
      if (reached >= 3) { later(wayId === 'express' ? 2.6 : 4.4 + i / 4, 0.8); step('deliver'); }
      if (reached >= 4) { later(8, 0.9); step('return'); }
      if (refund && !i) { later(6, 0.9); orders.refund(p.artistId, p.id, { amount: refund, version: p.version }); }
    });
  }
  return room.state.orders;
}
