import { describe, expect, it } from "vitest";
import { getAllowedOrigins, getAppBaseUrl, validateServerEnvironment } from "./env";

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
        SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("rejeita origens vazias disfarçadas de lista em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
        CORS_ALLOWED_ORIGINS: " , , ",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("aceita configuração de produção completa", () => {
    const config = validateServerEnvironment({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
      SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
      CORS_ALLOWED_ORIGINS: "https://app.aoda.com",
      APP_BASE_URL: "https://app.aoda.com",
    });
    expect(config.NODE_ENV).toBe("production");
    expect(config.CORS_ALLOWED_ORIGINS).toEqual(["https://app.aoda.com"]);
    expect(config.APP_BASE_URL).toBe("https://app.aoda.com");
  });

  it("exige APP_BASE_URL em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
        CORS_ALLOWED_ORIGINS: "https://app.aoda.com",
      }),
    ).toThrow("APP_BASE_URL");
  });

  it("rejeita origens curinga em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
        CORS_ALLOWED_ORIGINS: "*",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("usa TRUST_PROXY=0 por omissão e rejeita valores não numéricos", () => {
    const config = validateServerEnvironment({});
    expect(config.TRUST_PROXY).toBe("0");
    expect(() => validateServerEnvironment({ TRUST_PROXY: "true" })).toThrow("TRUST_PROXY");
  });

  it("rejeita SESSION_SECRET demasiado curto em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "curto",
        CORS_ALLOWED_ORIGINS: "https://app.aoda.com",
      }),
    ).toThrow("SESSION_SECRET");
  });

  it("valida PORT e RATE_LIMIT_PER_MINUTE", () => {
    expect(validateServerEnvironment({ PORT: "3001", RATE_LIMIT_PER_MINUTE: "500" }).PORT).toBe("3001");
    expect(() => validateServerEnvironment({ PORT: "0" })).toThrow("PORT");
    expect(() => validateServerEnvironment({ PORT: "abc" })).toThrow("PORT");
    expect(() => validateServerEnvironment({ RATE_LIMIT_PER_MINUTE: "0" })).toThrow("RATE_LIMIT_PER_MINUTE");
  });

  it("rejeita origens sem protocolo em produção", () => {
    expect(() =>
      validateServerEnvironment({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/postgres",
        SESSION_SECRET: "super-secret-key-com-32-caracteres-ok",
        CORS_ALLOWED_ORIGINS: "app.aoda.com",
      }),
    ).toThrow("CORS_ALLOWED_ORIGINS");
  });

  it("valida APP_BASE_URL quando presente", () => {
    expect(validateServerEnvironment({ APP_BASE_URL: "https://aoda-store.com/" }).APP_BASE_URL).toBe("https://aoda-store.com/");
    expect(() => validateServerEnvironment({ APP_BASE_URL: "aoda-store.com" })).toThrow("APP_BASE_URL");
    expect(() => validateServerEnvironment({ APP_BASE_URL: "ftp://aoda-store.com" })).toThrow("APP_BASE_URL");
    expect(() => validateServerEnvironment({ APP_BASE_URL: "https://aoda-store.com/path?x=1" })).toThrow("APP_BASE_URL");
  });

  it("resolve a base pública sem barra final e usa CORS como fallback", () => {
    expect(getAppBaseUrl({ APP_BASE_URL: "https://aoda-store.com///" })).toBe("https://aoda-store.com");
    expect(getAppBaseUrl({ CORS_ALLOWED_ORIGINS: "https://www.aoda-store.com/,https://aoda-store.com" })).toBe("https://www.aoda-store.com");
    expect(getAppBaseUrl({})).toBe("http://localhost:3001");
  });
});
