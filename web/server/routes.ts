import type { SideName } from './settings.ts';

/**
 * Everything a browser may reach, written out. An address that is not in this file does not exist for the side
 * that was asked, so a new endpoint in a service stays private until someone adds it here on purpose.
 */
export interface Route {
  methods: string[]; path: RegExp; to: 'gallery' | 'orders';
  /** For logs: the shape of the address, never the order number in it. */
  name: string;
  limit: 'read' | 'write' | 'find'; most: number;
  /** Passed on with the buyer's order key. */
  orderKey: boolean;
  /** Public and the same for everyone, so safe to compress. */
  open: boolean;
}

const KB = 1024, ID = '[A-Za-z0-9-]{1,80}';
function route(methods: string, name: string, to: Route['to'], extra: Partial<Route> = {}): Route {
  const list = methods.split(' ');
  return {
    methods: list.includes('GET') ? [...list, 'HEAD'] : list, name, to,
    path: new RegExp(`^${name.replaceAll('.', '\\.').replaceAll('{id}', ID).replace('{picture}', '[0-9a-f]{32}')}$`),
    limit: 'write', most: 64 * KB, orderKey: false, open: false, ...extra,
  };
}

const PICTURE = route('GET', '/pictures/{picture}.jpg', 'gallery');
const SETTINGS = route('GET', '/api/settings', 'gallery', { open: true });

export const API: Record<SideName, Route[]> = {
  shop: [
    PICTURE, SETTINGS,
    route('GET', '/api/works', 'gallery', { open: true }),
    route('GET', '/api/works/{id}', 'gallery', { open: true }),
    route('GET', '/api/artists', 'gallery', { open: true }),
    route('GET', '/api/artists/{id}', 'gallery', { open: true }),
    // Asked for every time the basket changes. It is a POST only because the basket doesn't fit in an address.
    route('POST', '/api/quote', 'orders', { limit: 'read' }),
    route('POST', '/api/orders', 'orders'),
    route('POST', '/api/orders/find', 'orders', { limit: 'find' }),
    route('GET', '/api/orders/{id}', 'orders', { orderKey: true }),
    ...['confirm', 'cancel', 'forget'].map(step => route('POST', `/api/orders/{id}/${step}`, 'orders', { orderKey: true })),
  ],
  studio: [
    PICTURE, SETTINGS,
    route('GET', '/api/studio/me', 'gallery'),
    route('GET POST', '/api/studio/works', 'gallery'),
    route('GET PUT', '/api/studio/works/{id}', 'gallery'),
    route('POST', '/api/studio/works/{id}/state', 'gallery'),
    route('POST', '/api/studio/stock', 'gallery'),
    route('POST', '/api/studio/draft', 'gallery'),
    route('POST', '/api/studio/pictures', 'gallery', { most: 1100 * KB }),
    route('GET PUT', '/api/studio/page', 'gallery'),
    route('GET', '/api/studio/parcels', 'orders'),
    route('GET', '/api/studio/parcels/{id}', 'orders'),
    route('POST', '/api/studio/parcels/{id}/step', 'orders'),
    route('POST', '/api/studio/parcels/{id}/refund', 'orders'),
    route('GET', '/api/studio/sales', 'orders'),
  ],
  office: [
    PICTURE, SETTINGS,
    route('GET', '/api/office/me', 'gallery'),
    route('GET POST', '/api/office/artists', 'gallery'),
    route('PUT', '/api/office/artists/{id}', 'gallery'),
    route('GET', '/api/office/orders', 'orders'),
    route('GET', '/api/office/orders/{id}', 'orders'),
    route('POST', '/api/office/parcels/{id}/refund', 'orders'),
    route('GET', '/api/office/sales', 'orders'),
  ],
};
/** Who can sign in to the practice shop. */
export const DEMO_PEOPLE = route('GET', '/api/demo/people', 'gallery');

const page = (...names: string[]) => names.map(n => new RegExp(`^${n.replace('{id}', ID)}$`));
/** Addresses that open a page. Anything else gets the same page with a 404, and the page says so. */
export const PAGES: Record<SideName, RegExp[]> = {
  shop: page('/', '/works', '/works/{id}', '/artists', '/artists/{id}', '/basket', '/checkout', '/orders', '/orders/{id}', '/about'),
  studio: page('/', '/orders', '/orders/{id}', '/works', '/works/{id}', '/page'),
  office: page('/', '/orders', '/orders/{id}', '/artists', '/artists/{id}'),
};

/** A work's or an artist's page, which is worth a proper title when someone shares it. */
export const SHARED = new RegExp(`^/(works|artists)/(${ID})$`);
