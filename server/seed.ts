import "dotenv/config";
import { ensureInventorySeed, getConnectionError } from "./db";
import { loadLocalEnv } from "./_core/env";

loadLocalEnv();

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL não está configurado. Define-o antes de correr o seed.");
    process.exit(1);
  }

  await ensureInventorySeed();

  if (getConnectionError()) {
    console.error("Não foi possível ligar à base de dados:", getConnectionError()?.message);
    process.exit(1);
  }

  console.log("Catálogo base garantido de forma idempotente (categorias e produtos).");
  process.exit(0);
}

main().catch((error) => {
  console.error("Erro ao executar o seed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
