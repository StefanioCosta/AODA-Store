import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashPassword, signSessionToken, verifyPassword, verifySessionToken } from "./auth";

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

describe("palavras-passe", () => {
  it("verifica um hash scrypt válido", async () => {
    const hash = await hashPassword("palavra-passe-de-teste");
    await expect(verifyPassword("palavra-passe-de-teste", hash)).resolves.toBe(true);
    await expect(verifyPassword("palavra-passe-errada", hash)).resolves.toBe(false);
  });

  it("rejeita hashes vazios ou malformados sem lançar", async () => {
    await expect(verifyPassword("qualquer", null)).resolves.toBe(false);
    await expect(verifyPassword("qualquer", "")).resolves.toBe(false);
    await expect(verifyPassword("qualquer", "sem-separador")).resolves.toBe(false);
    await expect(verifyPassword("qualquer", "salt:")).resolves.toBe(false);
    await expect(verifyPassword("qualquer", "salt:zz")).resolves.toBe(false);
  });
});
