import crypto from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { parse as parseCookie } from "cookie";
import { jwtVerify, SignJWT } from "jose";
import { getSessionCookieOptions, SESSION_TTL_MS } from "./cookies";

const scryptAsync = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const DEV_FALLBACK_SECRET = "aoda-dev-session-secret-change-in-production";

export const SESSION_COOKIE_NAME = "aoda_session";
export { SESSION_TTL_MS };

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret) return new TextEncoder().encode(secret);
  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing required environment variable: SESSION_SECRET");
  }
  return new TextEncoder().encode(DEV_FALLBACK_SECRET);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, KEY_LENGTH)) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, "hex");
  if (!keyBuffer.length) return false;
  const derived = (await scryptAsync(password, salt, keyBuffer.length)) as Buffer;
  if (derived.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(derived, keyBuffer);
}

export async function signSessionToken(payload: { userId: string; role: string; sessionId: string }): Promise<string> {
  return new SignJWT({ role: payload.role, sid: payload.sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getSessionSecret());
}

export async function verifySessionToken(token: string): Promise<{ userId: string; sessionId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSessionSecret());
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    if (typeof payload.sid !== "string" || !payload.sid) return null;
    return { userId: payload.sub, sessionId: payload.sid };
  } catch {
    return null;
  }
}

export function readSessionToken(req: Request): string | null {
  const bearerHeader = req.headers.authorization;
  if (bearerHeader?.startsWith("Bearer ")) {
    const token = bearerHeader.slice(7).trim();
    if (token) return token;
  }
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  const parsed = parseCookie(rawCookie);
  return parsed[SESSION_COOKIE_NAME]?.trim() || null;
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, getSessionCookieOptions(req));
}

export function clearSessionCookie(req: Request, res: Response) {
  const { maxAge: _maxAge, ...options } = getSessionCookieOptions(req);
  res.clearCookie(SESSION_COOKIE_NAME, options);
}
