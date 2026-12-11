export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Limitador de tasa en memoria por ventana deslizante.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;
  private lastCleanupAt = 0;

  constructor(maxHits: number, windowMs: number) {
    this.maxHits = Math.max(1, maxHits);
    this.windowMs = Math.max(1000, windowMs);
  }

  private prune(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      this.hits.delete(key);
    } else {
      this.hits.set(key, active);
    }
    if (now - this.lastCleanupAt > this.windowMs) {
      this.lastCleanupAt = now;
      for (const [k, list] of this.hits.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length === 0) {
          this.hits.delete(k);
        } else if (fresh.length !== list.length) {
          this.hits.set(k, fresh);
        }
      }
    }
    return active;
  }

  /**
   * Comprueba si la clave aún tiene cupo disponible (sin consumir aún).
   */
  check(key: string, now: number = Date.now()): RateLimitDecision {
    const active = this.prune(key, now);
    if (active.length >= this.maxHits) {
      const oldest = active[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds, remaining: 0 };
    }
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.maxHits - active.length),
    };
  }

  /**
   * Registra un evento (por ejemplo un intento o un fallo) y devuelve el estado restante.
   */
  record(key: string, now: number = Date.now()): RateLimitDecision {
    const active = this.prune(key, now);
    if (active.length >= this.maxHits) {
      const oldest = active[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSeconds, remaining: 0 };
    }
    active.push(now);
    this.hits.set(key, active);
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remaining: Math.max(0, this.maxHits - active.length),
    };
  }

  reset(key: string) {
    this.hits.delete(key);
  }
}
