/**
 * Polite HTTP client for public data endpoints (Node 20+/Electron main only).
 * - Bounded concurrency, timeouts, exponential backoff with jitter, Retry-After.
 * - Injectable fetch: Electron passes `net.fetch` so system proxy settings apply.
 * - No credentials, cookies or user identifiers are ever sent.
 */
export type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string>; method?: string }) => Promise<{
  ok: boolean; status: number; headers: { get(name: string): string | null }; arrayBuffer(): Promise<ArrayBuffer>; text(): Promise<string>;
}>;

export class HttpError extends Error {
  constructor(readonly status: number, readonly url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

export type HttpOptions = {
  fetch?: FetchLike;
  concurrency?: number;
  retries?: number;
  timeoutMs?: number;
  userAgent?: string;
  /** For tests: replace the delay function. */
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class HttpClient {
  private active = 0;
  private queue: Array<() => void> = [];
  readonly opts: Required<Omit<HttpOptions, 'fetch'>> & { fetch: FetchLike };
  requests = 0;
  bytes = 0;

  constructor(opts: HttpOptions = {}) {
    this.opts = {
      fetch: opts.fetch ?? (globalThis.fetch as unknown as FetchLike),
      concurrency: opts.concurrency ?? 6,
      retries: opts.retries ?? 3,
      timeoutMs: opts.timeoutMs ?? 60_000,
      userAgent: opts.userAgent ?? 'NULL-OS-prototype/0.3.3 (paper-trading game; historical data cache)',
      sleep: opts.sleep ?? defaultSleep,
    };
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.opts.concurrency) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  /** GET with retries. 404 is returned as null (a missing file is data, not an error). */
  async get(url: string, kind: 'text' | 'bytes', opts: { signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<string | Uint8Array | null> {
    return this.slot(async () => {
      let attempt = 0;
      for (;;) {
        opts.signal?.throwIfAborted();
        const ctl = new AbortController();
        const onAbort = () => ctl.abort(opts.signal?.reason);
        opts.signal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => ctl.abort(new Error(`Timeout after ${this.opts.timeoutMs} ms`)), this.opts.timeoutMs);
        try {
          this.requests++;
          const res = await this.opts.fetch(url, { signal: ctl.signal, headers: { 'User-Agent': this.opts.userAgent, ...opts.headers } });
          if (res.status === 404) return null;
          if (!res.ok) {
            const retryable = res.status === 429 || res.status === 418 || res.status >= 500;
            if (!retryable || attempt >= this.opts.retries) throw new HttpError(res.status, url);
            const ra = Number(res.headers.get('retry-after'));
            await this.opts.sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : this.backoff(attempt));
            attempt++;
            continue;
          }
          if (kind === 'text') {
            const t = await res.text();
            this.bytes += t.length;
            return t;
          }
          const b = new Uint8Array(await res.arrayBuffer());
          this.bytes += b.byteLength;
          return b;
        } catch (e) {
          if (opts.signal?.aborted) throw e;
          if (e instanceof HttpError) throw e;
          if (attempt >= this.opts.retries) throw e;
          await this.opts.sleep(this.backoff(attempt));
          attempt++;
        } finally {
          clearTimeout(timer);
          opts.signal?.removeEventListener('abort', onAbort);
        }
      }
    });
  }

  private backoff(attempt: number) {
    return Math.min(30_000, 500 * 2 ** attempt) * (0.75 + Math.random() * 0.5);
  }
}

/** Run `fn` over items with bounded parallelism, preserving result order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      signal?.throwIfAborted();
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
