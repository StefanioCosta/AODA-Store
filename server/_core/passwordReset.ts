import crypto from "node:crypto";

/** Tempo de vida de um link de recuperação de palavra-passe. */
export const PASSWORD_RESET_TTL_MS = 30 * 60_000;

/**
 * Gera um token opaco de 256 bits. Apenas o hash SHA-256 é guardado na base de
 * dados, para que um dump comprometido não permita reutilizar links.
 */
export function createPasswordResetToken() {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, tokenHash: hashPasswordResetToken(token) };
}

export function hashPasswordResetToken(token: string) {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export function isPasswordResetTokenExpired(expiresAt: Date, now = Date.now()) {
  return expiresAt.getTime() <= now;
}
