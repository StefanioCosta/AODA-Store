import { loadLocalEnv } from "./_core/env";

loadLocalEnv();

const relevantVariables = [
  "DATABASE_URL",
  "SESSION_SECRET",
  "UPLOADS_DIR",
  "NODE_ENV",
  "PORT",
  "TRUST_PROXY",
  "CORS_ALLOWED_ORIGINS",
  "RATE_LIMIT_PER_MINUTE",
  "AUTO_SEED_INVENTORY",
  "CSP_SCRIPT_SRC",
  "CSP_CONNECT_SRC",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_WHATSAPP_FROM",
  "OWNER_WHATSAPP_TO",
  "VITE_WHATSAPP_NUMBER",
  "VITE_ANALYTICS_ENDPOINT",
] as const;

console.log("=== AODA Diagnóstico de Configuração ===\n");

for (const name of relevantVariables) {
  console.log(`${name}: ${process.env[name]?.trim() ? "✓ Carregado" : "✗ Não encontrado"}`);
}

if (process.env.DATABASE_URL) {
  try {
    const url = new URL(process.env.DATABASE_URL);
    console.log("\nDatabase URL Parser:");
    console.log("  Protocol:", url.protocol);
    console.log("  Host:", url.hostname);
    console.log("  Port:", url.port);
    console.log("  User:", url.username ? "✓ Configurado" : "✗ Ausente");
  } catch (error) {
    console.log("\n✗ DATABASE_URL inválida:", error instanceof Error ? error.message : error);
  }
}

console.log("\n=== Próximos passos ===");
console.log("Se DATABASE_URL não estiver carregado:");
console.log("1. Verifica se .env.local existe na raiz do projeto");
console.log("2. Confirma que o PostgreSQL está a correr");
console.log("3. Executa: pnpm dev");
console.log("\nSe as notificações aparecerem como skipped:");
console.log("1. Preenche TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM e OWNER_WHATSAPP_TO");
console.log("2. Reinicia o servidor");
