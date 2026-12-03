# AODA Store

Loja editorial AODA: React 19 + Vite no frontend, Express + tRPC no backend, PostgreSQL/Drizzle para dados, autenticação própria por cookie HttpOnly e armazenamento local de imagens. Notificações WhatsApp são opcionais via Twilio.

> **Documentação histórica:** [`README_PRODUCTION.md`](README_PRODUCTION.md), [`DEPLOYMENT.md`](DEPLOYMENT.md), [`docs/SETUP_SUPABASE.md`](docs/SETUP_SUPABASE.md) e [`docs/SECURITY_AUDIT.md`](docs/SECURITY_AUDIT.md) descrevem uma arquitetura antiga com Supabase Auth/Storage/MFA. O código atual não usa Supabase SDK, MFA, comprovativos nem dados bancários no checkout.

## 1. Arquitetura

```text
Browser (React/Vite)  --/api/trpc (cookie HttpOnly)-->  Express + tRPC (Node)
        |                                                   |
        | VITE_* (público)                                  | DATABASE_URL (privado)
        v                                                   v
Local uploads (uploads/)                            PostgreSQL + Twilio (opcional)
```

- `pnpm dev` arranca o Express com Vite em middleware mode (`server/_core/index.ts`).
- `pnpm build` gera `dist/public` (frontend) e `dist/index.js` (servidor).
- `pnpm start` serve o bundle e a API na porta `PORT` (por omissão `3001`).
- O SPA fallback é feito pelo Express.
- O rate limiter e a idempotência em memória exigem **um processo Node contínuo**.
- Não uses `server/index.ts`; ele é um entrypoint antigo que não regista tRPC nem os headers de segurança.

## 2. Pré-requisitos

- Node.js 20+ e pnpm 10 (`corepack enable`).
- PostgreSQL acessível (local, VPS ou um Postgres gerido).
- Opcional: conta Twilio com WhatsApp aprovado e templates.

## 3. Variáveis de ambiente

Copia `.env.local.example` para `.env.local` e preenche. `.env.local` está no `.gitignore` — nunca o commites.

| Variável | Onde é usada | Obrigatória | Notas |
| --- | --- | --- | --- |
| `DATABASE_URL` | servidor/Drizzle | sim | Ligação PostgreSQL. Nunca expor no frontend |
| `SESSION_SECRET` | servidor | sim em produção | Gera com `openssl rand -hex 32` |
| `UPLOADS_DIR` | servidor | não | Default `uploads`; pasta local de imagens |
| `NODE_ENV` | servidor | sim em produção | `pnpm dev` usa `development`; `pnpm start` usa `production` |
| `PORT` | servidor | não | Default `3001` |
| `TRUST_PROXY` | servidor | recomenda-se `1` atrás de proxy | Hops de proxy confiáveis para `req.ip` |
| `CORS_ALLOWED_ORIGINS` | servidor | sim em produção | Origens http(s) exatas, separadas por vírgula. `*` é rejeitado |
| `RATE_LIMIT_PER_MINUTE` | servidor | não | Default `500`; `/api/health` tem bypass |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO` | servidor | não | Sem estas, as notificações ficam em log |
| `TWILIO_CONTENT_SID_NEW_ORDER`, `..._LOW_STOCK`, `..._CUSTOMER_STATUS` | servidor | não | Templates aprovados usados nos envios |
| `VITE_WHATSAPP_NUMBER` | browser | não | Número público usado no checkout |
| `VITE_ANALYTICS_ENDPOINT`, `VITE_ANALYTICS_WEBSITE_ID` | browser | não | Se vazios, o script de analytics não é carregado |

Validação automática: `validateServerEnvironment()` em `server/_core/env.ts` falha o arranque se `DATABASE_URL`, `SESSION_SECRET` ou `CORS_ALLOWED_ORIGINS` faltarem em produção, se as origens não forem http(s) ou se `DATABASE_URL` não for PostgreSQL. O log `[Server Init]` mostra apenas booleanos.

```bash
cp .env.local.example .env.local
chmod 600 .env.local
pnpm exec tsx server/diagnose.ts   # mostra presença/ausência das chaves, sem revelar valores
```

## 4. Base de dados e primeiro administrador

1. Cria a base de dados PostgreSQL e define `DATABASE_URL`.
2. Aplica o schema:

```bash
pnpm db:push
```

3. Cria ou promove um administrador:

```bash
pnpm exec tsx server/createAdmin.ts "Nome Completo" "admin@exemplo.com" "palavra-passe-com-8+"
```

4. Entra em `/login` e abre `/admin`.

> A autenticação é própria: as palavras-passe são guardadas com `scrypt`, a sessão é um JWT de 24 h num cookie `HttpOnly`/`SameSite=Lax`, e a role é lida de `public.profiles` em cada pedido.

## 5. Desenvolvimento

```bash
pnpm install
pnpm dev
```

- App: `http://localhost:3001`
- Health check: `http://localhost:3001/api/health`
- Uploads: `./uploads/`

## 6. Build e produção

```bash
pnpm check
pnpm test
pnpm build
pnpm start
```

Em produção define pelo menos:

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
CORS_ALLOWED_ORIGINS=https://www.seu-dominio.com
DATABASE_URL=postgresql://...
SESSION_SECRET=...
UPLOADS_DIR=/srv/aoda-store/uploads
```

Se usares Nginx/Caddy, faz proxy de tudo para o processo Node (incluindo `/api/trpc` e `/uploads`) e garante que o SPA fallback é feito pelo Express. O limite de body deve permitir uploads até 12 MB.

### systemd

`/etc/systemd/system/aoda-store.service`:

```ini
[Unit]
Description=AODA Store
After=network.target

[Service]
Type=simple
User=deploy
Group=deploy
WorkingDirectory=/srv/aoda-store
EnvironmentFile=/srv/aoda-store/.env.local
ExecStart=/usr/bin/pnpm start
Restart=always
RestartSec=5
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now aoda-store
sudo systemctl status aoda-store
journalctl -u aoda-store -f
```

## 7. Painel de administração

`/admin` tem oito abas:

1. **Visão geral** — vendas, encomendas, stock, categorias e atalhos.
2. **Operações** — receita dos últimos seis meses, ticket médio e mais vendidos.
3. **Produtos** — criar/editar peças, upload de imagens, stock, arquivar/reativar e eliminar.
4. **Categorias** — criar, editar, arquivar/reativar e eliminar.
5. **Encomendas** — pesquisa, filtros, detalhe, mudança de estado, histórico e notificações.
6. **Clientes** — pesquisa, permissões e ligação às encomendas.
7. **Auditoria** — registo paginado das ações administrativas.
8. **Definições** — portes, limites, contacto, modelo de mensagem e estado da integração WhatsApp.

Acesso reservado a perfis com `role = 'admin'`. O servidor protege todas as operações administrativas com `adminProcedure`.

## 8. Segurança e operação

- O checkout só suporta **pagamento na entrega**; por isso a opção não pode ser desativada.
- Sem variáveis Twilio, os envios de WhatsApp ficam registados como `skipped` e apenas em log.
- Faz backup regular do PostgreSQL e da pasta `uploads/`.
- Rotaciona `SESSION_SECRET`, `TWILIO_AUTH_TOKEN` e a password de `DATABASE_URL` após qualquer partilha de `.env.local`.
- Nunca exponhas `DATABASE_URL`, `SESSION_SECRET` ou tokens Twilio em variáveis `VITE_*`.
- Confirma que `.env.local` está com `chmod 600` e que `uploads/` não vai para o Git.

## 9. Resolução de problemas

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| `Missing required environment variable: DATABASE_URL` | Falta a ligação em produção | Definir `DATABASE_URL` |
| `Missing required environment variable: SESSION_SECRET` | Falta o segredo em produção | Gerar e definir `SESSION_SECRET` |
| `Missing required environment variable: CORS_ALLOWED_ORIGINS` | Falta a origem em produção | Definir a origem exata com `https://` |
| `CORS_ALLOWED_ORIGINS deve conter apenas origens http(s) válidas` | `*`, domínio sem protocolo ou valor inválido | Corrigir a variável |
| `/admin` diz “perfil Cliente” | A conta não tem `role = 'admin'` | Promover em `public.profiles` ou usar `server/createAdmin.ts` |
| “Não foi possível confirmar a tua permissão” | Falha de base de dados em `auth.me` | Ver `[Context DB Error]` e o health check |
| Notificação fica `skipped` | Twilio não configurado | Preencher `TWILIO_*` e `OWNER_WHATSAPP_TO` |
| Upload não aparece | `UPLOADS_DIR` sem permissões | Garantir escrita na pasta e restart |
| Página em branco em `/admin` | Proxy sem SPA fallback | Fazer proxy para o processo Node, não diretamente para `dist/public` |
