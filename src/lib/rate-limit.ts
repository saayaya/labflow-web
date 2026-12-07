/**
 * 零外部依赖、有界容量的滑动窗口限流器：
 * 保护 /api/v1/auth/login 与 /api/v1/auth/register 免受暴力破解与 bcrypt CPU 饥饿 DoS。
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  timestamps: number[];
}

export class MemoryRateLimiter {
  private readonly store = new Map<string, Bucket>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
    private readonly maxBuckets = 2000
  ) {}

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const existing = this.store.get(key);
    const active = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.store.set(key, { timestamps: active });
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    // 超过容量上限时淘汰最旧桶，杜绝内存泄漏 DoS
    if (!existing && this.store.size >= this.maxBuckets) {
      const firstKey = this.store.keys().next().value;
      if (firstKey !== undefined) {
        this.store.delete(firstKey);
      }
    }

    active.push(now);
    this.store.set(key, { timestamps: active });
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  }

  get size(): number {
    return this.store.size;
  }

  reset(): void {
    this.store.clear();
  }
}

const globalForRateLimit = globalThis as unknown as {
  authRateLimiter?: MemoryRateLimiter;
};

export const authRateLimiter =
  globalForRateLimit.authRateLimiter ??
  new MemoryRateLimiter(
    Number(process.env.AUTH_RATE_LIMIT_MAX || 40),
    Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 5 * 60 * 1000)
  );

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.authRateLimiter = authRateLimiter;
}
