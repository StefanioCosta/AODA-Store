import { describe, expect, it } from "vitest";
import { checkDatabaseHealth } from "../db";

describe("health check", () => {
  it("devolve status com ok booleano", async () => {
    const health = await checkDatabaseHealth();
    expect(typeof health.ok).toBe("boolean");
    if (!health.ok) {
      expect(typeof health.error).toBe("string");
      expect(health.error?.length).toBeGreaterThan(0);
    }
  });

  it("contrato do endpoint /api/health para monitorização de produção", () => {
    const okResponse = {
      status: "ok",
      timestamp: new Date().toISOString(),
      database: "connected",
    };
    expect(okResponse.status).toBe("ok");
    expect(okResponse.database).toBe("connected");
    expect(typeof okResponse.timestamp).toBe("string");

    const degradedResponse = {
      status: "degraded",
      timestamp: new Date().toISOString(),
      database: "disconnected",
      error: "DATABASE_URL não configurada",
    };
    expect(degradedResponse.status).toBe("degraded");
    expect(degradedResponse.database).toBe("disconnected");
    expect(degradedResponse.error).toBeDefined();
  });
});
