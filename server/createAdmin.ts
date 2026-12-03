import "dotenv/config";
import { eq } from "drizzle-orm";
import { profiles } from "../drizzle/schema";
import { hashPassword } from "./_core/auth";
import { loadLocalEnv } from "./_core/env";
import { getDb } from "./db";

loadLocalEnv();

async function main() {
  const [, , name, email, password] = process.argv;

  if (!name || !email || !password) {
    console.error("Uso: pnpm exec tsx server/createAdmin.ts \"Nome Completo\" \"email@exemplo.com\" \"palavra-passe\"");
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
  const passwordHash = await hashPassword(password);

  const existing = (await db.select().from(profiles).where(eq(profiles.email, normalizedEmail)).limit(1))[0];
  if (existing) {
    await db
      .update(profiles)
      .set({
        name: name.trim(),
        passwordHash,
        role: "admin",
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, existing.id));
    console.log(`Admin atualizado: ${normalizedEmail}`);
  } else {
    await db.insert(profiles).values({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: "admin",
    });
    console.log(`Admin criado: ${normalizedEmail}`);
  }

  process.exit(0);
}

main().catch((error) => {
  console.error("Erro ao criar/atualizar admin:", error);
  process.exit(1);
});
