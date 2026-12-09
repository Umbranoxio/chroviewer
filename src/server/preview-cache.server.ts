import { Result } from 'better-result';

interface CacheEntry<T> {
  expires: number;
  value: T;
}

export class TtlLruCache<T, E = never> {
  private readonly entries = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<Result<T, E>>>();

  constructor(
    private readonly limit: number,
    private readonly defaultTtlMs: number,
  ) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) return undefined;
    if (entry.expires < Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, ttlMs = this.defaultTtlMs) {
    this.entries.delete(key);
    this.entries.set(key, { expires: Date.now() + ttlMs, value });
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= this.limit) break;
      this.entries.delete(oldest);
    }
  }

  getOrLoad(key: string, load: () => Promise<Result<T, E>>, ttlForValue?: (value: T) => number): Promise<Result<T, E>> {
    const cached = this.get(key);
    if (cached !== undefined) return Promise.resolve(Result.ok(cached));
    return this.inflight.getOrInsertComputed(key, () => {
      const request = load();
      void request.then(
        (result) => {
          this.inflight.delete(key);
          if (result.isOk()) this.set(key, result.value, ttlForValue?.(result.value));
        },
        () => {
          this.inflight.delete(key);
        },
      );
      return request;
    });
  }
}
