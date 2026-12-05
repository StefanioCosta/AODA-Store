import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { getSessionCookieOptions, SESSION_TTL_MS } from "./cookies";

function makeRequest(options: { secure?: boolean; trustProxy?: boolean; forwardedProto?: string }) {
  return {
    secure: options.secure ?? false,
    protocol: options.secure ? "https" : "http",
    headers: options.forwardedProto ? { "x-forwarded-proto": options.forwardedProto } : {},
    app: { get: (key: string) => (key === "trust proxy" ? options.trustProxy ?? 0 : undefined) },
  } as unknown as Request;
}

describe("opções do cookie de sessão", () => {
  it("marca o cookie como HttpOnly, SameSite=Lax e com TTL de 24h", () => {
    const options = getSessionCookieOptions(makeRequest({}));
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe("lax");
    expect(options.path).toBe("/");
    expect(options.maxAge).toBe(SESSION_TTL_MS);
  });

  it("só marca Secure quando a ligação é HTTPS", () => {
    expect(getSessionCookieOptions(makeRequest({ secure: true })).secure).toBe(true);
    expect(getSessionCookieOptions(makeRequest({ secure: false })).secure).toBe(false);
  });

  it("ignora X-Forwarded-Proto de clientes quando trust proxy está desligado", () => {
    const options = getSessionCookieOptions(makeRequest({ trustProxy: false, forwardedProto: "https" }));
    expect(options.secure).toBe(false);
  });

  it("usa X-Forwarded-Proto quando trust proxy está configurado", () => {
    expect(getSessionCookieOptions(makeRequest({ trustProxy: true, forwardedProto: "https" })).secure).toBe(true);
    expect(getSessionCookieOptions(makeRequest({ trustProxy: true, forwardedProto: "http" })).secure).toBe(false);
  });
});
