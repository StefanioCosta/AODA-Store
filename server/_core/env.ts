import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const localEnvCandidates = [
  path.resolve(process.cwd(), ".env.local"),
  path.resolve(__dirname, "../../.env.local"),
  path.resolve(__dirname, "../.env.local"),
];
const localEnvPath = localEnvCandidates.find((candidate) => fs.existsSync(candidate)) ?? path.resolve(process.cwd(), ".env.local");

export function loadLocalEnv(filePath = localEnvPath) {
  if (!fs.existsSync(filePath)) {
    return false;
  }

  dotenv.config({ path: filePath, override: false });
  return true;
}

loadLocalEnv();
dotenv.config();

export const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:3001",
  "http://localhost:5173",
  "http://127.0.0.1:3001",
  "http://127.0.0.1:5173",
];

export function getAllowedOrigins(raw?: string) {
  const values = (raw ?? process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return values.length > 0 ? values : DEFAULT_ALLOWED_ORIGINS;
}

/** Base pública (sem barra final) usada em links de email e redirecionamentos. */
export function getAppBaseUrl(env: Record<string, string | undefined> = process.env) {
  const configured = env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return getAllowedOrigins(env.CORS_ALLOWED_ORIGINS)[0]?.replace(/\/+$/, "") || "http://localhost:3001";
}

export function validateServerEnvironment(env: Record<string, string | undefined> = process.env) {
  const providedOrigins = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const normalized = {
    NODE_ENV: env.NODE_ENV ?? "development",
    PORT: env.PORT ?? "3001",
    DATABASE_URL: env.DATABASE_URL?.trim() || undefined,
    SESSION_SECRET: env.SESSION_SECRET?.trim() || undefined,
    UPLOADS_DIR: env.UPLOADS_DIR?.trim() || "uploads",
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID?.trim() || undefined,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN?.trim() || undefined,
    TWILIO_WHATSAPP_FROM: env.TWILIO_WHATSAPP_FROM?.trim()?.replace(/^whatsapp:/, "") || undefined,
    OWNER_WHATSAPP_TO: env.OWNER_WHATSAPP_TO?.trim()?.replace(/^whatsapp:/, "") || undefined,
    TWILIO_CONTENT_SID_NEW_ORDER: env.TWILIO_CONTENT_SID_NEW_ORDER?.trim() || undefined,
    TWILIO_CONTENT_SID_LOW_STOCK: env.TWILIO_CONTENT_SID_LOW_STOCK?.trim() || undefined,
    TWILIO_CONTENT_SID_CUSTOMER_STATUS: env.TWILIO_CONTENT_SID_CUSTOMER_STATUS?.trim() || undefined,
    RATE_LIMIT_PER_MINUTE: env.RATE_LIMIT_PER_MINUTE ?? "500",
    TRUST_PROXY: env.TRUST_PROXY ?? "0",
    CORS_ALLOWED_ORIGINS: getAllowedOrigins(env.CORS_ALLOWED_ORIGINS),
    APP_BASE_URL: env.APP_BASE_URL?.trim() || undefined,
    CSP_SCRIPT_SRC: env.CSP_SCRIPT_SRC?.trim() || "",
    CSP_CONNECT_SRC: env.CSP_CONNECT_SRC?.trim() || "",
    AUTO_SEED_INVENTORY: env.AUTO_SEED_INVENTORY?.trim() === "true",
  };

  if (normalized.NODE_ENV === "production" && !normalized.DATABASE_URL) {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  if (normalized.NODE_ENV === "production" && !normalized.SESSION_SECRET) {
    throw new Error("Missing required environment variable: SESSION_SECRET");
  }

  if (normalized.NODE_ENV === "production" && (normalized.SESSION_SECRET?.length ?? 0) < 32) {
    throw new Error("SESSION_SECRET deve ter pelo menos 32 caracteres (gera com: openssl rand -hex 32)");
  }

  if (!/^\d+$/.test(normalized.PORT) || Number(normalized.PORT) < 1 || Number(normalized.PORT) > 65535) {
    throw new Error("PORT deve ser um inteiro entre 1 e 65535");
  }

  if (!/^\d+$/.test(normalized.RATE_LIMIT_PER_MINUTE) || Number(normalized.RATE_LIMIT_PER_MINUTE) < 1) {
    throw new Error("RATE_LIMIT_PER_MINUTE deve ser um inteiro positivo");
  }

  if (normalized.NODE_ENV === "production" && providedOrigins.length === 0) {
    throw new Error("Missing required environment variable: CORS_ALLOWED_ORIGINS");
  }

  if (normalized.NODE_ENV === "production") {
    if (normalized.CORS_ALLOWED_ORIGINS.includes("*")) {
      throw new Error("CORS_ALLOWED_ORIGINS não pode conter wildcard");
    }
    const invalidOrigins = normalized.CORS_ALLOWED_ORIGINS.filter((origin) => {
      try {
        const parsed = new URL(origin);
        return !["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin;
      } catch {
        return true;
      }
    });
    if (invalidOrigins.length) {
      throw new Error("CORS_ALLOWED_ORIGINS deve conter apenas origens http(s) válidas");
    }
  }

  if (normalized.APP_BASE_URL) {
    let parsed: URL;
    try {
      parsed = new URL(normalized.APP_BASE_URL);
    } catch {
      throw new Error("APP_BASE_URL deve ser um URL http(s) válido");
    }
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("APP_BASE_URL deve usar http ou https");
    }
    if (parsed.search || parsed.hash) {
      throw new Error("APP_BASE_URL não pode conter query string ou fragmento");
    }
  } else if (normalized.NODE_ENV === "production") {
    throw new Error("Missing required environment variable: APP_BASE_URL");
  }

  if (!/^\d+$/.test(normalized.TRUST_PROXY)) {
    throw new Error("TRUST_PROXY deve ser um número inteiro de hops (0 = sem proxy)");
  }

  if (normalized.DATABASE_URL) {
    try {
      const parsed = new URL(normalized.DATABASE_URL);
      if (!parsed.protocol.startsWith("postgres")) {
        throw new Error("DATABASE_URL must use a PostgreSQL connection string");
      }
    } catch {
      throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
    }
  }

  return normalized;
}
