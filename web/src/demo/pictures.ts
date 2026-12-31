import { Check } from './check.ts';
import type { Tab } from './tab.ts';

const MOST_BYTES = 700 * 1024, MOST_SIDE = 6000;
const name = (image: string) => /^pictures\/([0-9a-f]{32})\.jpg$/.exec(image)?.[1];

/** Pictures an artist adds. They stay in this tab, so unlike the real service this only reads them and strips nothing. */
export class Pictures {
  readonly #tab: Tab;
  constructor(tab: Tab) { this.#tab = tab; }

  add(artistId: string, data: string | null) {
    const wrong = (message: string): never => { const check = new Check(); check.need(false, 'image', message); check.done(); throw new Error(message); };
    if (!data) return wrong('Choose a picture.');
    if (data.length > (MOST_BYTES / 3) * 4 + 8) return wrong('This picture is too big. Make it 700 KB or smaller.');
    let bytes: string;
    try { bytes = atob(data); } catch { return wrong("The picture didn't arrive whole. Try again."); }
    const size = sizeOf(bytes);
    if (typeof size === 'string') return wrong(size);
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    this.#tab.set(`picture.${id}`, `${artistId} ${data}`);
    return { image: `pictures/${id}.jpg`, ...size };
  }

  /** True when this artist may show the image: a drawing that ships with the shop, or a picture of their own. */
  mayUse(artistId: string, image: string) { return /^art\/[a-z0-9]+(-[a-z0-9]+)*\.svg$/.test(image) || this.#read(image)?.[0] === artistId; }
  address(image: string) { const data = this.#read(image)?.[1]; return data ? `data:image/jpeg;base64,${data}` : null; }
  #read(image: string) { const id = name(image); return id ? this.#tab.get(`picture.${id}`)?.split(' ') : undefined; }
}

/** Walks the pieces of a JPEG up to its frame, which holds the size. Gives a message when there is something to fix. */
function sizeOf(bytes: string): { width: number; height: number } | string {
  const u8 = (at: number) => bytes.charCodeAt(at), u16 = (at: number) => (u8(at) << 8) | u8(at + 1);
  if (u8(0) !== 0xff || u8(1) !== 0xd8) return "This isn't a JPEG picture. Save it as a JPEG and try again.";
  for (let at = 2; at + 9 < bytes.length && u8(at) === 0xff; at += 2 + u16(at + 2)) {
    if (![0xc0, 0xc1, 0xc2].includes(u8(at + 1))) continue;
    const height = u16(at + 5), width = u16(at + 7);
    if (!width || !height) break;
    return Math.max(width, height) > MOST_SIDE ? `This picture is too large. Make each side ${MOST_SIDE} pixels or less.` : { width, height };
  }
  return 'This picture is damaged or incomplete. Save it again as a JPEG and try once more.';
}
