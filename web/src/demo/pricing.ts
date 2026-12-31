import type { BasketLine, DeliveryWay, Line, Quote, QuoteParcel, QuoteProblem, Settings } from '../shared/types.ts';

/** A choice as the gallery sells it now. */
export interface Item { sku: string; workId: string; title: string; label: string; image: string; artistId: string; artistName: string; price: number; stock: number }

/** Basis points of an amount, halves up, in whole numbers all the way. */
export const portion = (amount: number, points: number) => Number((BigInt(amount) * BigInt(points) + 5000n) / 10000n);
export const sum = <T,>(all: T[], of: (one: T) => number) => all.reduce((n, one) => n + of(one), 0);

/** Prices a basket. `way` is null while none is picked, which leaves delivery out. contract/pricing-cases.json holds the worked examples. */
export function price(basket: BasketLine[], items: Map<string, Item>, way: DeliveryWay | null, settings: Settings): Quote {
  const problems: QuoteProblem[] = [], byArtist = new Map<string, { name: string; lines: Line[] }>();
  let place = 0;
  for (const { sku, qty } of basket) {
    const item = items.get(sku);
    if (!item) { problems.push({ sku, code: 'gone', message: 'This is no longer for sale. Remove it to go on.', most: 0 }); continue; }
    const wrong = problem(qty, item, ++place, settings);
    if (wrong) problems.push(wrong);
    // A line with a problem stays in the basket as asked, so the buyer sees what to change.
    const { workId, title, label, image, artistId, artistName, price } = item, parcel = byArtist.get(artistId) ?? { name: artistName, lines: [] };
    parcel.lines.push({ sku, workId, title, label, image, price, qty, total: price * qty });
    byArtist.set(artistId, parcel);
  }
  const parcels = [...byArtist].map(([artistId, { name, lines }]): QuoteParcel => {
    const goods = sum(lines, l => l.total), cost = way?.price ?? 0, freeFrom = cost > 0 ? way?.freeFrom ?? null : null, free = freeFrom !== null && goods >= freeFrom;
    const delivery = free ? 0 : cost, tax = portion(goods, settings.taxRate);
    return { artistId, artistName: name, lines, goods, delivery, tax, total: goods + delivery + tax, toFree: freeFrom !== null && !free ? freeFrom - goods : null };
  });
  return {
    parcels, count: sum(parcels, p => sum(p.lines, l => l.qty)), goods: sum(parcels, p => p.goods), delivery: sum(parcels, p => p.delivery), tax: sum(parcels, p => p.tax),
    total: sum(parcels, p => p.total), currency: settings.currency, problems,
  };
}

function problem(qty: number, { sku, title, stock }: Item, place: number, { maxLines, maxEach }: Settings): QuoteProblem | null {
  if (stock <= 0) return { sku, code: 'sold_out', message: `${title} has sold out. Remove it to go on.`, most: 0 };
  if (place > maxLines) return { sku, code: 'fewer', message: `An order can hold up to ${maxLines} different things. Remove ${title} to go on.`, most: 0 };
  const most = Math.min(stock, maxEach);
  if (qty <= most) return null;
  return { sku, code: 'fewer', most, message: stock > maxEach ? `You can order up to ${most} of ${title}.` : `Only ${most} of ${title} ${most === 1 ? 'is' : 'are'} left.` };
}
