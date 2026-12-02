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

export const ENV = {
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
} as const;

export type AppEnv = typeof ENV;

export function assertEnv(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function validateServerEnvironment(env: Record<string, string | undefined> = process.env) {
  const normalized = {
    NODE_ENV: env.NODE_ENV ?? "development",
    PORT: env.PORT ?? "3001",
    DATABASE_URL: env.DATABASE_URL?.trim() || undefined,
    SUPABASE_URL: env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim() || undefined,
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY?.trim() || env.VITE_SUPABASE_ANON_KEY?.trim() || undefined,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined,
    SUPABASE_STORAGE_BUCKET: env.SUPABASE_STORAGE_BUCKET?.trim() || "product-images",
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID?.trim() || undefined,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN?.trim() || undefined,
    TWILIO_WHATSAPP_FROM: env.TWILIO_WHATSAPP_FROM?.trim()?.replace(/^whatsapp:/, "") || undefined,
    OWNER_WHATSAPP_TO: env.OWNER_WHATSAPP_TO?.trim()?.replace(/^whatsapp:/, "") || undefined,
    TWILIO_CONTENT_SID_NEW_ORDER: env.TWILIO_CONTENT_SID_NEW_ORDER?.trim() || undefined,
    TWILIO_CONTENT_SID_LOW_STOCK: env.TWILIO_CONTENT_SID_LOW_STOCK?.trim() || undefined,
    TWILIO_CONTENT_SID_PROOF: env.TWILIO_CONTENT_SID_PROOF?.trim() || undefined,
    TWILIO_CONTENT_SID_CUSTOMER_STATUS: env.TWILIO_CONTENT_SID_CUSTOMER_STATUS?.trim() || undefined,
    ADMIN_MFA_REQUIRED: env.ADMIN_MFA_REQUIRED ?? "true",
    RATE_LIMIT_PER_MINUTE: env.RATE_LIMIT_PER_MINUTE ?? "500",
    TRUST_PROXY: env.TRUST_PROXY ?? "1",
    CORS_ALLOWED_ORIGINS: getAllowedOrigins(env.CORS_ALLOWED_ORIGINS),
  };

  if (normalized.NODE_ENV === "production" && !normalized.DATABASE_URL) {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  if (normalized.NODE_ENV === "production" && !env.CORS_ALLOWED_ORIGINS?.trim()) {
    throw new Error("Missing required environment variable: CORS_ALLOWED_ORIGINS");
  }

  if (normalized.NODE_ENV === "production") {
    const invalidOrigins = normalized.CORS_ALLOWED_ORIGINS.filter((origin) => {
      try {
        const parsed = new URL(origin);
        return !["http:", "https:"].includes(parsed.protocol);
      } catch {
        return true;
      }
    });
    if (invalidOrigins.length) {
      throw new Error("CORS_ALLOWED_ORIGINS deve conter apenas origens http(s) válidas");
    }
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

  if (normalized.SUPABASE_URL && !/^https?:\/\//.test(normalized.SUPABASE_URL)) {
    throw new Error("SUPABASE_URL must be a valid URL");
  }

  return normalized;
}

export default ENV;
