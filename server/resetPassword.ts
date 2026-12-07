import "dotenv/config";
import { and, eq, isNull } from "drizzle-orm";
import { passwordResetTokens, profiles, sessions } from "../drizzle/schema";
import { hashPassword } from "./_core/auth";
import { loadLocalEnv } from "./_core/env";
import { getDb } from "./db";

loadLocalEnv();

async function main() {
  const [, , email, password] = process.argv;

  if (!email || !password) {
    console.error("Uso: pnpm exec tsx server/resetPassword.ts \"email@exemplo.com\" \"nova-palavra-passe\"");
    process.exit(1);
  }

  if (password.length < 8) {
    console.error("A palavra-passe deve ter pelo menos 8 caracteres.");
    process.exit(1);
  }

  const db = getDb();
  if (!db) {
    console.error("DATABASE_URL não está configurado ou a base de dados não está acessível.");
    process.exit(1);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existing = (await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1))[0];

  if (!existing) {
    console.error("Utilizador não encontrado.");
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.update(profiles).set({ passwordHash, updatedAt: new Date() }).where(eq(profiles.id, existing.id));
    await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, existing.id), isNull(sessions.revokedAt)));
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, existing.id));
  });

  console.log(`Password atualizada e sessões revogadas: ${normalizedEmail}`);
  process.exit(0);
}

main().catch((error) => {
  console.error("Erro ao atualizar a password:", error);
  process.exit(1);
});
