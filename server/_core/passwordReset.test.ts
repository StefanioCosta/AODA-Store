import { describe, expect, it } from "vitest";
import {
  createPasswordResetToken,
  hashPasswordResetToken,
  isPasswordResetTokenExpired,
  PASSWORD_RESET_TTL_MS,
} from "./passwordReset";

describe("tokens de recuperação de palavra-passe", () => {
  it("gera tokens opacos e apenas expõe o hash", () => {
    const { token, tokenHash } = createPasswordResetToken();

    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(tokenHash).toBe(hashPasswordResetToken(token));
    expect(token).not.toBe(tokenHash);
  });

  it("gera tokens diferentes em cada chamada", () => {
    const first = createPasswordResetToken();
    const second = createPasswordResetToken();

    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it("deteta expiração no instante limite", () => {
    const now = Date.now();
    expect(isPasswordResetTokenExpired(new Date(now + PASSWORD_RESET_TTL_MS), now)).toBe(false);
    expect(isPasswordResetTokenExpired(new Date(now), now)).toBe(true);
    expect(isPasswordResetTokenExpired(new Date(now - 1), now)).toBe(true);
  });
});
