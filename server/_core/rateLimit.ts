type RequestLike = {
  method?: string;
  path?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: {
    remoteAddress?: string | null;
  };
  ip?: string;
};

export type RateLimitOptions = {
  maxRequestsPerMinute?: number;
  windowMs?: number;
};

const defaultOptions: Required<RateLimitOptions> = {
  maxRequestsPerMinute: 500,
  windowMs: 60_000,
};

export function shouldSkipRateLimitRequest(req: RequestLike) {
  const method = (req.method || "GET").toUpperCase();
  const path = req.path || "/";

  if (method === "OPTIONS") return true;
  if (path.startsWith("/@")) return true;
  if (path.startsWith("/src/")) return true;
  if (path.startsWith("/node_modules/")) return true;
  if (path.startsWith("/assets/")) return true;
  if (path.startsWith("/public/")) return true;
  if (path === "/favicon.ico" || path === "/manifest.json") return true;

  return false;
}

export function getClientIp(req: RequestLike) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export type AttemptLimiterOptions = {
  maxAttempts?: number;
  windowMs?: number;
};

const defaultAttemptOptions: Required<AttemptLimiterOptions> = {
  maxAttempts: 5,
  windowMs: 15 * 60_000,
};

type Bucket = { count: number; windowStart: number };
const MAX_TRACKED_KEYS = 50_000;

/**
 * Remove janelas expiradas e, se ainda houver demasiadas chaves, descarta as
 * mais antigas. Evita crescimento ilimitado de memória com IPs/e-mails únicos.
 */
function pruneBuckets(buckets: Map<string, Bucket>, now: number, windowMs: number) {
  if (buckets.size < 10_000) return;
  buckets.forEach((bucket, key) => {
    if (now - bucket.windowStart >= windowMs) buckets.delete(key);
  });
  let overflow = buckets.size - MAX_TRACKED_KEYS;
  if (overflow <= 0) return;
  buckets.forEach((_bucket, key) => {
    if (overflow <= 0) return;
    buckets.delete(key);
    overflow -= 1;
  });
}

/**
 * Limiter de tentativas (login/registo). É intencionalmente stateful e em
 * memória: a app deve correr num único processo Node.
 */
export function createAttemptLimiter(options: AttemptLimiterOptions = {}) {
  const config = { ...defaultAttemptOptions, ...options };
  const buckets = new Map<string, Bucket>();

  function prune(now: number) {
    pruneBuckets(buckets, now, config.windowMs);
  }

  function getBucket(key: string, now: number) {
    const bucket = buckets.get(key);
    if (!bucket || now - bucket.windowStart >= config.windowMs) {
      return { count: 0, windowStart: now };
    }
    return bucket;
  }

  return {
    isBlocked(key: string, now = Date.now()) {
      return getBucket(key, now).count >= config.maxAttempts;
    },
    retryAfterMs(key: string, now = Date.now()) {
      const bucket = getBucket(key, now);
      return bucket.count >= config.maxAttempts
        ? Math.max(config.windowMs - (now - bucket.windowStart), 0)
        : 0;
    },
    recordAttempt(key: string, now = Date.now()) {
      prune(now);
      const bucket = getBucket(key, now);
      bucket.count += 1;
      buckets.set(key, bucket);
    },
    reset(key: string) {
      buckets.delete(key);
    },
    clear() {
      buckets.clear();
    },
  };
}

export function normalizeAuthEmail(email: string) {
  return email.trim().toLowerCase();
}

export function createRateLimiter(options: RateLimitOptions = {}) {
  const config = { ...defaultOptions, ...options };
  const buckets = new Map<string, Bucket>();

  function prune(now: number) {
    pruneBuckets(buckets, now, config.windowMs);
  }

  return function check(req: RequestLike, now = Date.now()) {
    if (shouldSkipRateLimitRequest(req)) {
      return { allowed: true, skipped: true, retryAfterMs: 0 };
    }

    prune(now);
    const ip = getClientIp(req);
    const bucket = buckets.get(ip) ?? { count: 0, windowStart: now };

    if (now - bucket.windowStart > config.windowMs) {
      bucket.count = 0;
      bucket.windowStart = now;
    }

    bucket.count += 1;
    buckets.set(ip, bucket);

    const allowed = bucket.count <= config.maxRequestsPerMinute;
    return {
      allowed,
      skipped: false,
      retryAfterMs: allowed ? 0 : Math.max(config.windowMs - (now - bucket.windowStart), 0),
      count: bucket.count,
    };
  };
}
