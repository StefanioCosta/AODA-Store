# Runbook operacional (AODA Store)

Documento operacional mínimo para staging/produção no Render. Não substitui aconselhamento jurídico.

## 1. Contactos e responsáveis (preencher pelo dono)

- Responsável técnico: __________________
- Responsável do negócio/privacidade: __________________
- Contacto público loja: aoda.g@outlook.pt / +244 956 308 694
- Identificação legal completa (entidade/NIF/endereço): __________________ (obrigatório publicar antes do lançamento público)

## 2. Monitorização e alertas

- Health check: `GET /api/health` (deve devolver 200 + `status: ok`).
- GitHub Actions: workflow `.github/workflows/healthcheck.yml` usa secret `APP_HEALTH_URL` (ex.: `https://www.seudominio.com/api/health`).
- Render: ativar alertas de falha de deploy/health check e rever logs após cada deploy.
- Logs: não devem conter passwords, tokens, segredos ou dados sensíveis desnecessários.

## 3. Backups e recuperação

### Base de dados (PostgreSQL)
- Render Postgres: confirmar plano com backups/PITR no Dashboard. Fazer também export lógico periódico para armazenamento externo.
- Local/VPS: `pnpm backup:db` (usa `DATABASE_URL`, cria dump em `backups/db/`, valida com `pg_restore --list`).
- Retenção sugerida: 7 diários + 4 semanais + 3 mensais (ajustar ao negócio). RPO/RTO alvo: definir pelo dono.

### Uploads
- `pnpm backup:uploads` (copia `uploads/` para `backups/uploads/`).
- No Render, o disco persistente deve ter cópia externa periódica.

### Restore (testar em staging)
1. Colocar app em manutenção / parar escrita.
2. Restaurar DB: `pnpm exec bash scripts/restore-db.sh backups/db/<ficheiro>.dump`
3. Confirmar schema: `pnpm db:migrate`
4. Restaurar `uploads/`.
5. Validar `/api/health`, login, catálogo, encomenda e admin.

## 4. Resposta a incidentes (segurança/dados)

1. **Detetar/Conter**: bloquear acesso afetado, revogar sessões (`resetPassword` CLI ou revogação em BD), rodar segredos (`SESSION_SECRET`, `RESEND_API_KEY`, `TWILIO_AUTH_TOKEN`, password DB), desativar integrações comprometidas.
2. **Avaliar**: identificar dados/sistemas afetados, janela temporal, causa raiz, evidências (logs).
3. **Recuperar**: aplicar correção, restaurar backup se necessário, validar com testes.
4. **Notificar**: se houver incidente com dados pessoais, avaliar obrigação de notificação à APD e aos titulares conforme Lei n.º 22/11. Prazo interno conservador: iniciar avaliação imediata e notificar sem demora indevida; objetivo interno máximo de 72 horas quando aplicável.
5. **Registar**: data, impacto, ações, lições aprendidas.

## 5. Pedidos de titulares (privacidade)

Canal: aoda.g@outlook.pt (confirmar identidade antes de responder).
- Acesso/correção: exportar/atualizar dados de conta/encomendas pelo admin/BD.
- Eliminação: remover/anonimizar conta quando solicitado, salvo dados que devam ser retidos por obrigação legal/defesa de direitos (ex.: registos de encomendas). Revogar sessões.
- Prazo interno: até 15 dias úteis, salvo complexidade justificada.

## 6. Retenção (mínimo recomendado)

- Conta: enquanto ativa ou até pedido de eliminação (com exceções legais).
- Encomendas: conforme obrigação legal/contabilística e defesa de direitos (definir com contabilista/jurista).
- Tokens de reset: 30 minutos, uso único; limpeza automática/rotina.
- Sessões: até expiração/revogação; limpeza de expiradas/revogadas.
- Logs técnicos: 30–90 dias.
- Backups: conforme política de retenção definida.

## 7. Checklist antes de produção

- [ ] `SESSION_SECRET` forte e privado.
- [ ] `CORS_ALLOWED_ORIGINS` e `APP_BASE_URL` com domínio final HTTPS.
- [ ] `TRUST_PROXY=1` no Render.
- [ ] `RESEND_API_KEY` e `EMAIL_FROM` configurados e domínio verificado.
- [ ] `TWILIO_*` configurado (se WhatsApp ativo) e templates aprovados.
- [ ] `APP_HEALTH_URL` secret no GitHub.
- [ ] Backup/PITR ativo e restore testado.
- [ ] Domínio/DNS/SSL ativo.
- [ ] Identificação legal/NIF/endereço publicada.
- [ ] Admin criado com password forte; acessos mínimos.
