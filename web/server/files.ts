import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
};
const TEXT = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg', '.txt']);
/** Pictures and fonts keep their names when they change, so a browser asks again after a day. */
const SLOW = new Set(['.svg', '.woff2', '.jpg', '.png', '.webp', '.avif', '.ico']);

export interface Packed { body: Buffer; br: Buffer | null; gzip: Buffer | null; etag: string }
export interface SiteFile extends Packed { type: string; cache: string }

const squeezeBr = promisify(brotliCompress), squeezeGzip = promisify(gzip);
export const etagOf = (body: Buffer) => `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;

/** `quality` is the brotli level: 9 for files made once, because the last bit takes ten times as long, and lower for a page made on request. */
export async function pack(body: Buffer, quality: number): Promise<Packed> {
  const [br, gz] = body.length < 1000 ? [null, null] : await Promise.all([
    squeezeBr(body, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: body.length } }),
    squeezeGzip(body, { level: Math.min(quality, 9) }),
  ]);
  return { body, br, gzip: gz, etag: etagOf(body) };
}

/**
 * Reads a built site into memory at the start. Requests are then answered from this list and never turn into
 * a file path, so no address, however it is written, can reach another file on the machine.
 */
export async function loadSite(folder: string, done = new Map<string, Promise<Packed>>()): Promise<Map<string, SiteFile>> {
  const files = new Map<string, SiteFile>();
  /** The three sides share their pictures and fonts. Each is packed, and held in memory, once. */
  const once = (body: Buffer, text: boolean) => {
    const etag = etagOf(body), known = done.get(etag) ?? (text ? pack(body, 9) : Promise.resolve({ body, br: null, gzip: null, etag }));
    done.set(etag, known);
    return known;
  };
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  await Promise.all(entries.filter(e => e.isFile() && !e.name.startsWith('.')).map(async e => {
    const path = join(e.parentPath, e.name), address = `/${relative(folder, path).split(sep).join('/')}`, end = extname(e.name).toLowerCase();
    const type = TYPES[end];
    if (!type) return;
    const packed = await once(await readFile(path), TEXT.has(end));
    // The build puts a hash of the content in the name of everything under /assets, so those can be kept for good.
    const cache = address.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : SLOW.has(end) ? 'public, max-age=86400' : 'no-cache';
    files.set(address, { ...packed, type, cache });
  }));
  return files;
}
