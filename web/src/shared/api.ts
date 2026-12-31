/** A problem a page can show: the message says how to fix it, and `fields` says where. */
export class ApiError extends Error {
  readonly status: number; readonly code: string; readonly fields: Record<string, string>; readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown> | null) {
    super(typeof body?.message === 'string' ? body.message : 'Something went wrong. Try again.');
    this.status = status; this.code = typeof body?.code === 'string' ? body.code : 'unknown';
    this.fields = (body?.fields ?? {}) as Record<string, string>; this.body = body ?? {};
  }
}

export type Send = (path: string, init: RequestInit) => Promise<Response>;
export interface Api {
  get<T>(path: string, options?: Options): Promise<T>;
  post<T>(path: string, body?: unknown, options?: Options): Promise<T>;
  put<T>(path: string, body: unknown, options?: Options): Promise<T>;
}
interface Options { key?: string; signal?: AbortSignal }

/** `send` is the browser's fetch. The public demo passes a stand-in that answers inside the page. */
export function createApi(send: Send = (path, init) => fetch(path, init)): Api {
  async function call<T>(method: string, path: string, body: unknown, { key, signal }: Options = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (key) headers['X-Order-Key'] = key;
    let response: Response;
    try {
      response = await send(path, { method, headers, signal: signal ?? null, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new ApiError(0, { code: 'offline', message: 'No connection. Check your internet and try again.' });
    }
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || data === null) throw new ApiError(response.status, data);
    return data as T;
  }
  return {
    get: (path, options) => call('GET', path, undefined, options),
    post: (path, body = {}, options) => call('POST', path, body, options),
    put: (path, body, options) => call('PUT', path, body, options),
  };
}
