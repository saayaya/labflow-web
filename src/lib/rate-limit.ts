/**
 * 零外部依赖、有界容量抗驱逐滑动窗口限流器：
 * - 登录与注册使用独立实例，并分别叠加纯 IP 桶 + (IP, email) 复合桶，防止换邮箱绕过与定向驱逐；
 * - 满容淘汰时先清理过期空桶，其次仅淘汰最旧未封禁桶，保护活跃封禁记录不被噪声刷掉。
 */
export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface Bucket {
  timestamps: number[];
}

export function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback;
  return parsed;
}

export class MemoryRateLimiter {
  private readonly store = new Map<string, Bucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxBuckets: number;

  constructor(maxRequests: number, windowMs: number, maxBuckets = 2000) {
    this.maxRequests = Number.isSafeInteger(maxRequests) && maxRequests >= 1 ? maxRequests : 20;
    this.windowMs = Number.isSafeInteger(windowMs) && windowMs >= 1000 ? windowMs : 5 * 60 * 1000;
    this.maxBuckets = Number.isSafeInteger(maxBuckets) && maxBuckets >= 1 ? maxBuckets : 2000;
  }

  private evictIfNeeded(cutoff: number): void {
    if (this.store.size < this.maxBuckets) return;

    // 阶段 1：优先清理所有窗口已过期的空桶
    for (const [k, bucket] of this.store) {
      const latest = bucket.timestamps[bucket.timestamps.length - 1] ?? 0;
      if (latest <= cutoff) {
        this.store.delete(k);
      }
    }
    if (this.store.size < this.maxBuckets) return;

    // 阶段 2：优先淘汰最旧的“未触顶封禁”桶，防止攻击者发垃圾键驱逐被封禁目标桶
    for (const [k, bucket] of this.store) {
      const activeCount = bucket.timestamps.filter((t) => t > cutoff).length;
      if (activeCount < this.maxRequests) {
        this.store.delete(k);
        return;
      }
    }

    // 阶段 3：若全部桶均处于活跃封禁状态，则淘汰最旧一条守住内存硬上限
    const oldestKey = this.store.keys().next().value;
    if (oldestKey !== undefined) {
      this.store.delete(oldestKey);
    }
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const cutoff = now - this.windowMs;
    const existing = this.store.get(key);
    const active = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

    if (active.length >= this.maxRequests) {
      const oldest = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      // 删除后重插，刷新 LRU 顺序保护活跃封禁桶
      this.store.delete(key);
      this.store.set(key, { timestamps: active });
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    if (!existing) {
      this.evictIfNeeded(cutoff);
    } else {
      this.store.delete(key);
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

interface GlobalRateLimiters {
  loginIpRateLimiter?: MemoryRateLimiter;
  loginAccountRateLimiter?: MemoryRateLimiter;
  registerIpRateLimiter?: MemoryRateLimiter;
  registerAccountRateLimiter?: MemoryRateLimiter;
}

const g = globalThis as unknown as GlobalRateLimiters;
const windowMs = parsePositiveIntEnv(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 5 * 60 * 1000);

export const loginIpRateLimiter =
  g.loginIpRateLimiter ??
  new MemoryRateLimiter(parsePositiveIntEnv(process.env.LOGIN_IP_RATE_LIMIT_MAX, 60), windowMs);
g.loginIpRateLimiter = loginIpRateLimiter;

export const loginAccountRateLimiter =
  g.loginAccountRateLimiter ??
  new MemoryRateLimiter(parsePositiveIntEnv(process.env.LOGIN_ACCOUNT_RATE_LIMIT_MAX, 20), windowMs);
g.loginAccountRateLimiter = loginAccountRateLimiter;

export const registerIpRateLimiter =
  g.registerIpRateLimiter ??
  new MemoryRateLimiter(parsePositiveIntEnv(process.env.REGISTER_IP_RATE_LIMIT_MAX, 15), windowMs);
g.registerIpRateLimiter = registerIpRateLimiter;

export const registerAccountRateLimiter =
  g.registerAccountRateLimiter ??
  new MemoryRateLimiter(parsePositiveIntEnv(process.env.REGISTER_ACCOUNT_RATE_LIMIT_MAX, 8), windowMs);
g.registerAccountRateLimiter = registerAccountRateLimiter;
