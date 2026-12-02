import { describe, expect, it } from "vitest";
import { getAllowedOrigins, validateServerEnvironment } from "./env";

describe("ambiente do servidor", () => {
  it("aceita origins configuradas em produção e ignora valores vazios", () => {
    expect(getAllowedOrigins("https://app.aoda.com, https://admin.aoda.com, , localhost:3001")).toEqual([
      "https://app.aoda.com",
      "https://admin.aoda.com",
      "localhost:3001",
    ]);
  });

  it("rejeita DATABASE_URL inválida para produção", () => {
    expect(() =>
      validateServerEnvironment({
        DATABASE_URL: "not-a-url",
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_ANON_KEY: "anon-key",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      }),
    ).toThrow("DATABASE_URL");
  });

  it("exige CORS_ALLOWED_ORIGINS em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("aceita configuração de produção completa", () => {
    const config = validateServerEnvironment({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
      CORS_ALLOWED_ORIGINS: "https://app.aoda.com",
    });
    expect(config.NODE_ENV).toBe("production");
    expect(config.CORS_ALLOWED_ORIGINS).toEqual(["https://app.aoda.com"]);
  });

  it("rejeita origens curinga em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        CORS_ALLOWED_ORIGINS: "*",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });
});
