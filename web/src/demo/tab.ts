/** What the demo remembers, for this tab only. Memory comes first, so everything works where storage is blocked or full. */
export interface Tab { get(name: string): string | null; set(name: string, text: string): void; clear(): void }

/** Raise the number whenever what is kept changes its shape. Everything under another number is dropped. */
const ALL = 'artist-shops-demo.', SPACE = `${ALL}1.`;

export function openTab(): Tab {
  const memory = new Map<string, string>();
  const stored = <T,>(use: (s: Storage) => T): T | null => { try { return use(sessionStorage); } catch { return null; } };
  const drop = (which: (key: string) => boolean) => stored(s => Object.keys(s).filter(k => k.startsWith(ALL) && which(k)).forEach(k => s.removeItem(k)));
  drop(k => !k.startsWith(SPACE));
  return {
    get: name => memory.get(name) ?? stored(s => s.getItem(SPACE + name)),
    set: (name, text) => { memory.set(name, text); stored(s => s.setItem(SPACE + name, text)); },
    clear: () => { memory.clear(); drop(() => true); },
  };
}
