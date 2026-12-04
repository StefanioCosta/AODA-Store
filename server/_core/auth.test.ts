import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { signSessionToken, verifySessionToken } from "./auth";

describe("tokens de sessão", () => {
  const previousSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-session-secret-com-pelo-menos-32-caracteres";
  });

  afterEach(() => {
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
  });

  it("assina e verifica um token com userId e sessionId", async () => {
    const token = await signSessionToken({ userId: "user-1", role: "admin", sessionId: "session-1" });
    await expect(verifySessionToken(token)).resolves.toEqual({ userId: "user-1", sessionId: "session-1" });
  });

  it("rejeita tokens adulterados", async () => {
    const token = await signSessionToken({ userId: "user-1", role: "client", sessionId: "session-1" });
    await expect(verifySessionToken(`${token}extra`)).resolves.toBeNull();
  });
});
