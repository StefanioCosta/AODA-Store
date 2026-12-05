import { describe, expect, it } from "vitest";
import { checkDatabaseHealth } from "../db";
import { buildHealthPayload } from "./health";

describe("health check", () => {
  it("devolve status com ok booleano", async () => {
    const health = await checkDatabaseHealth();
    expect(typeof health.ok).toBe("boolean");
    if (!health.ok) {
      expect(typeof health.error).toBe("string");
      expect(health.error?.length).toBeGreaterThan(0);
    }
  });

  it("devolve contrato estável quando a base de dados está saudável", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(buildHealthPayload({ ok: true }, { production: true, now })).toEqual({
      status: "ok",
      timestamp: "2026-01-01T00:00:00.000Z",
      database: "connected",
    });
  });

  it("não expõe detalhes internos em produção", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const payload = buildHealthPayload({ ok: false, error: "Failed query: SELECT 1" }, { production: true, now });

    expect(payload).toEqual({
      status: "degraded",
      timestamp: "2026-01-01T00:00:00.000Z",
      database: "disconnected",
    });
    expect("error" in payload).toBe(false);
  });

  it("mostra o erro em desenvolvimento para diagnóstico", () => {
    const payload = buildHealthPayload({ ok: false, error: "ECONNREFUSED" }, { production: false });
    expect(payload.status).toBe("degraded");
    expect(payload.database).toBe("disconnected");
    expect("error" in payload && payload.error).toBe("ECONNREFUSED");
  });
});
