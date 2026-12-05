import type { Request } from "express";

export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function getSessionCookieOptions(req: Request) {
  // `req.secure` já respeita `trust proxy`; só olhamos para o cabeçalho quando
  // esse modo está explicitamente configurado, evitando confiar em input do cliente.
  const trustProxy = Boolean(req.app?.get?.("trust proxy"));
  const forwardedProto = req.headers["x-forwarded-proto"];
  const forwarded = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
  const secure = Boolean(req.secure) || (trustProxy && forwarded === "https");

  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}
