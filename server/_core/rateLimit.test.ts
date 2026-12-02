import { describe, expect, it } from "vitest";
import { createRateLimiter, shouldSkipRateLimitRequest } from "./rateLimit";

describe("rate limiter do servidor", () => {
  it("ignora requests de Vite/HMR e assets do frontend", () => {
    const limiter = createRateLimiter({ maxRequestsPerMinute: 3 });

    expect(shouldSkipRateLimitRequest({ path: "/@vite/client", method: "GET" } as any)).toBe(true);
    expect(shouldSkipRateLimitRequest({ path: "/assets/logo.png", method: "GET" } as any)).toBe(true);

    const first = limiter({ path: "/api/trpc/auth.me", method: "GET", socket: { remoteAddress: "127.0.0.1" }, headers: {} } as any, 1_000);
    const second = limiter({ path: "/api/trpc/auth.me", method: "GET", socket: { remoteAddress: "127.0.0.1" }, headers: {} } as any, 1_001);
    const third = limiter({ path: "/api/trpc/auth.me", method: "GET", socket: { remoteAddress: "127.0.0.1" }, headers: {} } as any, 1_002);
    const fourth = limiter({ path: "/api/trpc/auth.me", method: "GET", socket: { remoteAddress: "127.0.0.1" }, headers: {} } as any, 1_003);

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(true);
    expect(fourth.allowed).toBe(false);
  });

  it("não confia em X-Forwarded-For enviado pelo cliente", () => {
    const limiter = createRateLimiter({ maxRequestsPerMinute: 2 });
    const request = (spoofedIp: string) => ({
      path: "/api/trpc/orders.create",
      method: "POST",
      ip: "203.0.113.10",
      socket: { remoteAddress: "203.0.113.10" },
      headers: { "x-forwarded-for": spoofedIp },
    } as any);

    expect(limiter(request("1.1.1.1"), 1_000).allowed).toBe(true);
    expect(limiter(request("2.2.2.2"), 1_001).allowed).toBe(true);
    expect(limiter(request("3.3.3.3"), 1_002).allowed).toBe(false);
  });
});
