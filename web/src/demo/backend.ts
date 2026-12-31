import { createApi } from '../shared/api.ts';
import type { Side } from '../shared/side.tsx';
import type { Service } from './service.ts';
import { SETTINGS } from './settings.ts';
import type { SideName } from './state.ts';
import type { Tab } from './tab.ts';

export const PREFIX: Record<SideName, string> = { shop: '', studio: '/studio', office: '/office' };
/** For a picture this tab no longer has. An empty address would load the page itself. */
const NOTHING = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";

/** What each side gets from around it. The stand-in for the services is its own file, fetched while the first page is already on screen. */
export function openDemo(tab: Tab): Record<SideName, Side> {
  let here: Service | null = null, coming: Promise<Service> | null = null;
  const service = () => coming ??= import('./service.ts').then(m => (here = m.startService(tab)), (e: unknown) => { coming = null; throw e; });
  // A failure is shown by the first page that asks for something, which can then try again.
  service().catch(() => {});

  const picture = (image: string) => (image.startsWith('art/') ? `./${image}` : here?.picture(image) ?? NOTHING);
  const side = (name: SideName): Side => ({
    api: createApi(async (path, init) => (await service()).answer(name, path, init)), prefix: PREFIX[name], picture, settings: SETTINGS,
    keep: {
      get<T>(key: string) { try { return JSON.parse(tab.get(`${name}.${key}`) ?? 'null') as T | null; } catch { return null; } },
      set: (key, value) => tab.set(`${name}.${key}`, JSON.stringify(value)),
    },
  });
  return { shop: side('shop'), studio: side('studio'), office: side('office') };
}
