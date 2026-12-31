import type { Work, Artist } from '../src/shared/types.ts';

const SPECIAL: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (text: string) => text.replace(/[&<>"']/g, c => SPECIAL[c]!);

/** One line, short enough for a link preview, cut between words. */
export function line(text: string, most = 180): string {
  const whole = text.replace(/[\s\p{Cc}]+/gu, ' ').trim(), letters = [...whole];
  if (letters.length <= most) return whole;
  const cut = letters.slice(0, most - 1).join(''), space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > most / 2 ? space : cut.length).replace(/[\s,;:.]+$/, '')}…`;
}

export interface Card { title: string; text: string; image: string | null; alt: string; address: string; type: 'website' | 'profile' }

export const workCard = (work: Work): Omit<Card, 'address'> =>
  ({ title: `${work.title} by ${work.artistName}`, text: line(work.words || work.alt), image: work.image, alt: work.alt, type: 'website' });
export const artistCard = (artist: Artist, works: Work[]): Omit<Card, 'address'> =>
  ({ title: artist.name, text: line(artist.line || artist.story), image: works[0]?.image ?? null, alt: works[0]?.alt ?? '', type: 'profile' });

/** Puts the card into the page, so a shared link shows the work before any script has run. */
export function fill(html: string, card: Card, origin: string): string {
  const meta = (kind: 'name' | 'property', key: string, value: string) => `<meta ${kind}="${key}" content="${escape(value)}">`;
  const picture = card.image && /^[\w./-]+$/.test(card.image) ? `${origin}/${card.image.replace(/^\//, '')}` : null;
  const tags = [
    `<title>${escape(line(card.title, 120))}</title>`, meta('name', 'description', card.text), `<link rel="canonical" href="${escape(origin + card.address)}">`,
    meta('property', 'og:type', card.type), meta('property', 'og:title', card.title), meta('property', 'og:description', card.text), meta('property', 'og:url', origin + card.address),
    ...(picture ? [meta('property', 'og:image', picture), meta('property', 'og:image:alt', card.alt), meta('name', 'twitter:card', 'summary_large_image')] : []),
  ].join('\n    ');
  // Functions, not strings: in a replacement string "$&" in someone's title would mean something.
  return html
    .replace(/[ \t]*<meta\s[^>]*(?:name="description"|property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\n?/gi, () => '')
    .replace(/<title>[^<]*<\/title>/i, () => tags);
}
