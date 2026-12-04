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
      }),
    ).toThrow("DATABASE_URL");
  });

  it("exige SESSION_SECRET em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        CORS_ALLOWED_ORIGINS: "https://app.aoda.com",
      }),
    ).toThrow("SESSION_SECRET");
  });

  it("exige CORS_ALLOWED_ORIGINS em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("aceita configuração de produção completa", () => {
    const config = validateServerEnvironment({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
      SESSION_SECRET: "super-secret-key",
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
        SESSION_SECRET: "super-secret-key",
        CORS_ALLOWED_ORIGINS: "*",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("usa TRUST_PROXY=0 por omissão e rejeita valores não numéricos", () => {
    const config = validateServerEnvironment({});
    expect(config.TRUST_PROXY).toBe("0");
    expect(() => validateServerEnvironment({ TRUST_PROXY: "true" })).toThrow("TRUST_PROXY");
  });

  it("rejeita origens sem protocolo em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key",
        CORS_ALLOWED_ORIGINS: "app.aoda.com",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });
});
