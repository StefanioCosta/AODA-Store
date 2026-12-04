-- AODA Store — upgrade não destrutivo para bases legadas (Supabase-era).
--
-- NÃO faz parte do journal Drizzle. Aplica manualmente, com backup prévio, a
-- uma base que já tenha as tabelas criadas pelos SQLs históricos em
-- docs/historical/supabase/.
--
-- Introduz a tabela de sessões revogáveis necessária para o logout
-- server-side. É idempotente.

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "profiles"("id") ON DELETE CASCADE,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "sessions_user_index" ON "sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "sessions_expires_index" ON "sessions" ("expires_at");

-- Confirmação rápida após aplicar:
--   SELECT to_regclass('public.sessions');
--   SELECT count(*) FROM public.sessions;
