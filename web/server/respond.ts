import { STATUS_CODES, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http';
import type { Packed } from './files.ts';
import type { SideName } from './settings.ts';

const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

/** On every answer, the errors included. */
export function safeHeaders(side: SideName, origin: string): Record<string, string> {
  return {
    'Content-Security-Policy': POLICY,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(origin.startsWith('https:') ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    ...(side === 'shop' ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }),
  };
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: OutgoingHttpHeaders = {}) {
  const text = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': text.length, 'Cache-Control': 'no-store', ...headers });
  res.end(res.req.method === 'HEAD' ? undefined : text);
}

/** The same shape as every problem from the services, so the pages have one way to show them. */
export const sendProblem = (res: ServerResponse, status: number, code: string, message: string, headers: OutgoingHttpHeaders = {}) => sendJson(res, status, { code, message }, headers);

export function sendText(res: ServerResponse, status: number, headers: OutgoingHttpHeaders = {}) {
  const text = Buffer.from(`${STATUS_CODES[status] ?? 'Problem'}\n`);
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': text.length, 'Cache-Control': 'no-store', ...headers });
  res.end(res.req.method === 'HEAD' ? undefined : text);
}

/** True when the browser said it can read this kind of compression. `br;q=0` means it can't. */
export function accepts(req: IncomingMessage, coding: string): boolean {
  return (String(req.headers['accept-encoding'] ?? '')).split(',').some(part => {
    const [name, ...rest] = part.trim().toLowerCase().split(/\s*;\s*/);
    return name === coding && !rest.some(r => /^q=0(\.0*)?$/.test(r));
  });
}

export function sendPacked(req: IncomingMessage, res: ServerResponse, status: number, file: Packed, type: string, cache: string) {
  const headers: OutgoingHttpHeaders = { 'Cache-Control': cache, ETag: file.etag, ...(file.br ? { Vary: 'Accept-Encoding' } : {}) };
  const known = String(req.headers['if-none-match'] ?? '').split(',').map(t => t.trim().replace(/^W\//, ''));
  if (status === 200 && (known.includes(file.etag) || known.includes('*'))) { res.writeHead(304, headers); res.end(); return; }
  const br = file.br && accepts(req, 'br') ? file.br : null, gz = !br && file.gzip && accepts(req, 'gzip') ? file.gzip : null;
  const body = br ?? gz ?? file.body;
  res.writeHead(status, { ...headers, 'Content-Type': type, 'Content-Length': body.length, ...(br ? { 'Content-Encoding': 'br' } : gz ? { 'Content-Encoding': 'gzip' } : {}) });
  res.end(req.method === 'HEAD' ? undefined : body);
}
