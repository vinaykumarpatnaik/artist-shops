// The shapes the services send and receive. Money is in cents, lengths in millimetres, times in milliseconds since 1970.

export type Kind = 'painting' | 'drawing' | 'print' | 'textile' | 'papercut';
export type Feeling = 'calm' | 'cozy' | 'playful' | 'bold' | 'dreamy' | 'moody' | 'fresh' | 'hopeful';
export type Color = 'black' | 'white' | 'gray' | 'blue' | 'green' | 'yellow' | 'orange' | 'red' | 'pink' | 'brown';
export type Size = 'small' | 'medium' | 'large';
export type WorkState = 'draft' | 'live' | 'hidden';
export type Sort = 'best' | 'new' | 'price-up' | 'price-down';

export interface Artist { id: string; name: string; place: string; line: string; story: string; active: boolean; version: number }

/** A way to buy a work: the original, or a print in one size. */
export interface Choice { sku: string; label: string; width: number; height: number; price: number; stock: number; edition: number | null }

export interface Work {
  id: string; artistId: string; artistName: string; title: string; kind: Kind; medium: string; year: number;
  /** The artist's own words. */
  words: string;
  image: string; alt: string; width: number; height: number;
  feelings: Feeling[]; colors: Color[]; subjects: string[];
  state: WorkState; publishedAt: number | null; version: number; choices: Choice[];
}

/** One thing the search took from the buyer's words. `from` is the words it came from. */
export interface Part { type: 'feeling' | 'color' | 'size' | 'kind' | 'max' | 'min' | 'subject' | 'artist' | 'not'; value: string; label: string; from: string }
export interface Found {
  total: number; page: number; pages: number;
  /** `why` says which of the buyer's words this work met, and how. Empty when nothing was asked for. */
  results: { work: Work; why: string }[];
  understood: Part[];
  /** Words that matched nothing in the shop and were left out of the search. */
  ignored: string[];
}

export interface DeliveryWay { id: string; name: string; note: string; price: number; freeFrom: number | null; address: boolean }
export interface Settings { name: string; demo: boolean; currency: string; locale: string; timeZone: string; countries: string[]; delivery: DeliveryWay[]; taxName: string; taxRate: number; maxLines: number; maxEach: number; credit: string | null }

export interface BasketLine { sku: string; qty: number }
export interface Line { sku: string; workId: string; title: string; label: string; image: string; price: number; qty: number; total: number }
export interface QuoteProblem { sku: string; code: 'gone' | 'sold_out' | 'fewer'; message: string; most: number }
export interface QuoteParcel { artistId: string; artistName: string; lines: Line[]; goods: number; delivery: number; tax: number; total: number; toFree: number | null }
export interface Quote { parcels: QuoteParcel[]; count: number; goods: number; delivery: number; tax: number; total: number; currency: string; problems: QuoteProblem[] }

export interface Address { street: string; more: string; city: string; region: string; postcode: string; country: string }
export interface Customer { name: string; email: string; note: string; address: Address | null }
export type Pay = 'approve' | 'decline' | 'ask';
export interface OrderRequest { key: string; lines: BasketLine[]; delivery: string; customer: Customer; total: number; pay: Pay }

export type ParcelState = 'waiting' | 'new' | 'packed' | 'sent' | 'delivered' | 'cancelled' | 'returned';
export type Step = 'cancel' | 'pack' | 'send' | 'deliver' | 'return';
export interface ParcelEvent { at: number; what: string; note: string }
export interface Parcel {
  id: string; orderId: string; artistId: string; artistName: string; state: ParcelState; version: number; placedAt: number; lines: Line[];
  goods: number; delivery: number; tax: number; total: number; refunded: number;
  tracking: string; events: ParcelEvent[]; can: Step[];
}
export interface Order {
  id: string; state: 'waiting' | 'paid' | 'cancelled'; placedAt: number; customer: Customer; forgotten: boolean;
  deliveryId: string; deliveryName: string; goods: number; delivery: number; tax: number; total: number; refunded: number; currency: string;
  needsConfirm: boolean; parcels: Parcel[]; can: ('confirm' | 'cancel' | 'forget')[];
}
/** What an artist sees: their own parcel and where to send it. No email address. `fee` and `earns` are for them only. */
export interface StudioParcel extends Parcel { fee: number; earns: number; customer: { name: string; note: string; address: Address | null }; deliveryName: string; forgotten: boolean }

export interface Day { day: string; orders: number; total: number }
export interface StudioSales { toSend: number; earned30: number; orders30: number; days: Day[] }
export interface OfficeSales { today: number; sold30: number; fees30: number; orders30: number; toSend: number; late: StudioParcel[]; days: Day[] }

export interface Me { email: string; name: string; role: 'artist' | 'owner'; artistId: string | null }
export interface Draft { work: Partial<Work>; from: Record<string, string>; missing: { field: string; question: string }[] }
export interface OfficeArtist extends Artist { people: string[]; live: number }
export interface Page<T> { items: T[]; next: string | null }
