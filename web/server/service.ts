import { Agent, request, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http';
import { Agent as SafeAgent, request as safeRequest } from 'node:https';

export interface Ask { method: string; path: string; headers: OutgoingHttpHeaders; body: Buffer | null; signal: AbortSignal }
export type Service = (ask: Ask) => Promise<IncomingMessage>;

/** Talks to one service over connections that stay open between requests. */
export function connect(base: URL): Service & { close(): void } {
  const safe = base.protocol === 'https:', agent = new (safe ? SafeAgent : Agent)({ keepAlive: true, maxSockets: 200 });
  const once = ({ method, path, headers, body, signal }: Ask) => new Promise<IncomingMessage>((done, fail) => {
    const ask = (safe ? safeRequest : request)({
      hostname: base.hostname.replace(/^\[|\]$/g, ''), port: base.port, agent, method, path, signal,
      headers: { ...headers, ...(body ? { 'Content-Length': body.length } : {}) },
    }, done);
    ask.on('error', (e: NodeJS.ErrnoException) => fail(Object.assign(e, { reused: ask.reusedSocket })));
    ask.end(body);
  });
  const service: Service = async ask => {
    try { return await once(ask); } catch (e) {
      // The service may close a resting connection at the very moment we reuse it. Reading again is always safe.
      const stale = (e as { reused?: boolean; code?: string }).reused && (e as { code?: string }).code === 'ECONNRESET';
      if (stale && !ask.body && ask.method !== 'POST') return once(ask);
      throw e;
    }
  };
  return Object.assign(service, { close: () => agent.destroy() });
}

/** Reads a small JSON answer. Null when the service says no, answers something else or answers too much. */
export async function readJson<T>(answer: IncomingMessage): Promise<T | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of answer as AsyncIterable<Buffer>) {
    if ((size += part.length) > 1_000_000) { answer.destroy(); return null; }
    parts.push(part);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')) as T; } catch { return null; }
}

export class TooLarge extends Error {}

/** Holds the whole body before a service hears of it, so a slow or endless upload only ever costs us one buffer. */
export function readBody(req: IncomingMessage, most: number): Promise<Buffer> {
  return new Promise((done, fail) => {
    if (Number(req.headers['content-length'] ?? 0) > most) { fail(new TooLarge()); return; }
    const parts: Buffer[] = [];
    let size = 0;
    const take = (part: Buffer) => {
      if ((size += part.length) > most) { req.off('data', take); req.pause(); fail(new TooLarge()); } else parts.push(part);
    };
    req.on('data', take).on('end', () => done(Buffer.concat(parts))).on('error', fail);
  });
}
