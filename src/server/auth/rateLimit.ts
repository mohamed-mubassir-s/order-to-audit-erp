export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

/**
 * Fast in-memory token bucket rate limiter.
 * Default: 5 attempts per window (default 60 seconds).
 */
export class InMemoryRateLimiter {
  private store = new Map<string, RateLimitRecord>();

  constructor(
    private readonly maxRequests: number = 5,
    private readonly windowSeconds: number = 60
  ) {}

  public check(key: string): RateLimitResult {
    const now = Date.now();
    const existing = this.store.get(key);

    if (!existing || now >= existing.resetAt) {
      // First request or window expired
      this.store.set(key, {
        count: 1,
        resetAt: now + this.windowSeconds * 1000,
      });

      return {
        allowed: true,
        remaining: this.maxRequests - 1,
        retryAfterSeconds: 0,
      };
    }

    if (existing.count < this.maxRequests) {
      existing.count += 1;
      return {
        allowed: true,
        remaining: this.maxRequests - existing.count,
        retryAfterSeconds: 0,
      };
    }

    // Rate limited
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  public reset(key: string): void {
    this.store.delete(key);
  }

  public clear(): void {
    this.store.clear();
  }
}

// Global login rate limiter: 5 attempts per 60 seconds
export const loginRateLimiter = new InMemoryRateLimiter(5, 60);
