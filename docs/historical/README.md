# Documentação histórica

Estes documentos descrevem a arquitetura antiga da AODA Store (Supabase Auth/Storage/MFA, comprovativos de pagamento e dados bancários no checkout) e **não** representam o código atual.

Para o estado atual, usa o [`README.md`](../../README.md).

- `DEPLOYMENT.md`, `README_PRODUCTION.md`, `SETUP_SUPABASE.md`, `SECURITY_AUDIT.md`, `ANALISE_SEGURANCA_E_PAINES.md`, `RESOLUCAO_FINAL.md`, `RESUMO_TRABALHO_REALIZADO.md` e `ADMIN_SUPABASE_SETUP.sql` são históricos.
- `supabase/` contém as migrações SQL antigas. Não são executadas pelo Drizzle e não devem ser aplicadas a uma base nova.
- O baseline ativo é [`drizzle/0000_baseline.sql`](../../drizzle/0000_baseline.sql).
