import type { Request } from "express";

const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function getSessionCookieOptions(req: Request) {
  const forwardedProto = req.headers["x-forwarded-proto"];
  const protocol = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto || req.protocol;

  return {
    httpOnly: true,
    secure: protocol === "https",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE_MS,
  };
}
