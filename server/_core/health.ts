export type DatabaseHealth = { ok: boolean; error?: string };

type HealthPayloadOptions = {
  production: boolean;
  now?: Date;
};

/**
 * Constrói o corpo público de /api/health.
 * Em produção nunca expõe o erro interno da base de dados; o detalhe fica só no log.
 */
export function buildHealthPayload(health: DatabaseHealth, options: HealthPayloadOptions) {
  const timestamp = (options.now ?? new Date()).toISOString();

  if (health.ok) {
    return {
      status: "ok" as const,
      timestamp,
      database: "connected" as const,
    };
  }

  return {
    status: "degraded" as const,
    timestamp,
    database: "disconnected" as const,
    ...(options.production ? {} : { error: health.error ?? "Erro desconhecido" }),
  };
}
