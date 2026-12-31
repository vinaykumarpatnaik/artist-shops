import type { Settings } from '../shared/types.ts';

/** The same shop as services/gallery/src/main/resources/application.yaml with its demo profile. */
export const SETTINGS: Settings = {
  name: 'Pretend Gallery', demo: true, currency: 'USD', locale: 'en-US', timeZone: 'America/Los_Angeles', countries: ['US', 'CA'],
  delivery: [
    { id: 'post', name: 'Tracked post', note: '3 to 6 days', price: 900, freeFrom: 15000, address: true },
    { id: 'express', name: 'Express', note: '1 to 2 days', price: 2400, freeFrom: null, address: true },
    { id: 'collect', name: 'Collect from the artist', note: 'By arrangement', price: 0, freeFrom: null, address: false },
  ],
  taxName: 'Sales tax', taxRate: 800, maxLines: 20, maxEach: 5,
  credit: '© 2026 Vividha Bahuranga, a creator of many colors and styles',
};
/** What the gallery keeps of the goods, in basis points: 800 is 8%. */
export const GALLERY_FEE = 800;
