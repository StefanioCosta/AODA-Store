import type { Request, Response } from "express";
import { getActiveSession, getProfile } from "../db";
import type { Profile } from "../../drizzle/schema";
import { readSessionToken, verifySessionToken } from "./auth";

export type PublicProfile = Omit<Profile, "passwordHash">;
export type TrpcContext = { req: Request; res: Response; user: PublicProfile | null };

export function toPublicProfile(profile: Profile): PublicProfile {
  const { passwordHash: _passwordHash, ...rest } = profile;
  return rest;
}

export async function createContext({ req, res }: { req: Request; res: Response }): Promise<TrpcContext> {
  const token = readSessionToken(req);
  if (!token) {
    return { req, res, user: null };
  }

  const verified = await verifySessionToken(token);
  if (!verified) {
    return { req, res, user: null };
  }

  try {
    const session = await getActiveSession(verified.sessionId);
    if (!session || session.userId !== verified.userId) {
      return { req, res, user: null };
    }

    const profile = await getProfile(verified.userId);
    return { req, res, user: profile ? toPublicProfile(profile) : null };
  } catch (dbError) {
    console.error("[Context DB Error]", dbError);
    return { req, res, user: null };
  }
}
