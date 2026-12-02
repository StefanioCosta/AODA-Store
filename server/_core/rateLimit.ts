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

function getClientIp(req: RequestLike) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

export function createRateLimiter(options: RateLimitOptions = {}) {
  const config = { ...defaultOptions, ...options };
  const buckets = new Map<string, { count: number; windowStart: number }>();

  return function check(req: RequestLike, now = Date.now()) {
    if (shouldSkipRateLimitRequest(req)) {
      return { allowed: true, skipped: true, retryAfterMs: 0 };
    }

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
