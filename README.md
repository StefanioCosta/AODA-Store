# AODA Store

Loja editorial AODA: React 19 + Vite no frontend, Express + tRPC no backend, PostgreSQL/Drizzle para dados, autenticação própria por cookie HttpOnly e armazenamento local de imagens. Notificações WhatsApp são opcionais via Twilio.

> **Fonte única da verdade para deploy:** este README. Os documentos em [`docs/historical/`](docs/historical/) descrevem a arquitetura antiga com Supabase Auth/Storage/MFA, comprovativos e dados bancários. O código atual não usa Supabase SDK, MFA, comprovativos nem dados bancários no checkout.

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
- `pnpm start` serve o bundle e a API na porta `PORT` (default `3001`).
- O SPA fallback é feito pelo Express.
- `server/_core/index.ts` é o **único** entrypoint suportado. Não existe entrypoint estático alternativo.
- O rate limiter, os limites de autenticação e a idempotência em memória exigem **um único processo Node** (`instances: 1` no PM2).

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
| `PORT` | servidor | não | Default e deploy oficial: `3001` |
| `TRUST_PROXY` | servidor | sim atrás de proxy | `0` por omissão (exposição direta). Com Nginx/Caddy num hop, `1` |
| `CORS_ALLOWED_ORIGINS` | servidor | sim em produção | Origens http(s) exatas, separadas por vírgula. `*` é rejeitado |
| `RATE_LIMIT_PER_MINUTE` | servidor | não | Default `500`; `/api/health` tem bypass |
| `AUTO_SEED_INVENTORY` | servidor | não | `false` por omissão. `true` corre seed idempotente no arranque |
| `CSP_SCRIPT_SRC` / `CSP_CONNECT_SRC` | servidor | não | Origens extra para CSP (ex.: analytics externo), separadas por vírgula |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO` | servidor | não | Sem estas, as notificações ficam em log |
| `TWILIO_CONTENT_SID_NEW_ORDER`, `..._LOW_STOCK`, `..._CUSTOMER_STATUS` | servidor | não | Templates aprovados usados nos envios |
| `VITE_WHATSAPP_NUMBER` | browser | não | Número público usado no checkout |
| `VITE_ANALYTICS_ENDPOINT`, `VITE_ANALYTICS_WEBSITE_ID` | browser | não | Se vazios, o script de analytics não é carregado. Se externos, adiciona a origem a `CSP_SCRIPT_SRC`/`CSP_CONNECT_SRC` |

Validação automática: `validateServerEnvironment()` em `server/_core/env.ts` falha o arranque se `DATABASE_URL`, `SESSION_SECRET` ou `CORS_ALLOWED_ORIGINS` faltarem em produção, se as origens não forem http(s), se houver wildcard ou se `DATABASE_URL` não for PostgreSQL. O log `[Server Init]` mostra apenas booleanos.

```bash
cp .env.local.example .env.local
chmod 600 .env.local
pnpm exec tsx server/diagnose.ts   # mostra presença/ausência das chaves, sem revelar valores
```

## 4. Base de dados e primeiro administrador

### 4.1 Base nova (bootstrap oficial)

1. Cria uma base PostgreSQL vazia e define `DATABASE_URL`.
2. Aplica o baseline versionado:

```bash
pnpm db:migrate
```

O baseline `drizzle/0000_baseline.sql` cria todas as tabelas, enums, índices e FKs do schema atual (`drizzle/schema.ts`). O journal ativo (`drizzle/meta/_journal.json`) tem exatamente uma entrada.

### 4.2 Alterações de schema

```bash
pnpm db:generate   # gera nova migration a partir de drizzle/schema.ts
pnpm db:migrate    # aplica migrations pendentes
```

`pnpm db:push` continua disponível como atalho (`generate` + `migrate`). Nunca corras `db:migrate` contra produção sem backup e revisão da migration.

### 4.3 Base legada (criada com SQL Supabase)

As migrações antigas foram movidas para [`docs/historical/supabase/`](docs/historical/supabase/) e **não** são executadas pelo Drizzle. Se já tens uma base criada com esses SQLs:

- **Não** apliques o baseline `0000_baseline.sql` por cima de uma base que já tem tabelas.
- Faz backup e aplica o upgrade não destrutivo de sessões antes de arrancar esta versão:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/upgrade/legacy_sessions.sql
```

- Compara o schema real com `drizzle/schema.ts` e reconcilia manualmente o que faltar.
- Para uma base de produção antiga, a recriação controlada com dump/restore é a opção mais segura. Esta é uma decisão humana e não é automatizada.

### 4.4 Seed do catálogo

O seed é idempotente (`ON CONFLICT DO NOTHING`) e cria as categorias e peças base. Não corre automaticamente em produção.

```bash
pnpm db:seed
```

Para o garantir no arranque do servidor, define `AUTO_SEED_INVENTORY=true`. Em bases com catálogo gerido pelo admin, mantém `false`.

### 4.5 Primeiro administrador

```bash
pnpm exec tsx server/createAdmin.ts "Nome Completo" "admin@exemplo.com" "palavra-passe-com-8+"
```

Depois entra em `/login` e abre `/admin`.

> A autenticação é própria: as palavras-passe são guardadas com `scrypt`, a sessão é um JWT de 24 h num cookie `HttpOnly`/`SameSite=Lax`, com `sessionId` revogável no servidor. A role é lida de `public.profiles` em cada pedido.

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
PORT=3001
TRUST_PROXY=1
CORS_ALLOWED_ORIGINS=https://www.seu-dominio.com
DATABASE_URL=postgresql://...
SESSION_SECRET=...
UPLOADS_DIR=/var/www/aoda-store/uploads
```

Limites alinhados em toda a stack:

- Express/tRPC: JSON `12mb`, urlencoded `8mb`.
- Upload de imagem validado no servidor: máximo real `8MB`.
- Nginx: `client_max_body_size 15M`.

Se usares Nginx/Caddy, faz proxy de tudo para o processo Node (incluindo `/api/trpc` e `/uploads`) e garante que o SPA fallback é feito pelo Express.

### 6.1 systemd

O modelo versionado está em `deploy/systemd/aoda-store.service` (utilizador `aoda`, diretório `/var/www/aoda-store`, `dist/index.js`).

```bash
sudo cp deploy/systemd/aoda-store.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aoda-store
sudo systemctl status aoda-store
journalctl -u aoda-store -f
```

### 6.2 PM2 (alternativa)

```bash
pnpm add -g pm2
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup
```

Mantém `instances: 1`: o rate limiter e a idempotência são em memória.

### 6.3 Nginx

Usa `deploy/nginx.conf` como base. A app corre em `127.0.0.1:3001`; o proxy define `X-Forwarded-For` e `X-Forwarded-Proto`.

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
- Sessões são revogadas no servidor no logout. Tokens antigos deixam de ser aceites.
- Login e registo têm limites dedicados por IP e por e-mail, além do rate limit global.
- Sem variáveis Twilio, os envios de WhatsApp ficam registados como `skipped` e apenas em log.
- Em produção, o catálogo **não** usa fallback em memória: se a BD falhar, a API devolve erro explícito.
- Faz backup regular do PostgreSQL e da pasta `uploads/`.
- Rotaciona `SESSION_SECRET`, `TWILIO_AUTH_TOKEN` e a password de `DATABASE_URL` após qualquer partilha de `.env.local`.
- Nunca exponhas `DATABASE_URL`, `SESSION_SECRET` ou tokens Twilio em variáveis `VITE_*`.
- Confirma que `.env.local` está com `chmod 600` e que `uploads/` não vai para o Git.
- O CI corre `pnpm audit --prod --audit-level=high`; mantém as dependências de produção sem vulnerabilidades conhecidas.
- O workflow `.github/workflows/healthcheck.yml` usa o secret `APP_HEALTH_URL` (ex.: `https://www.seu-dominio.com/api/health`). Sem esse secret, o workflow termina com aviso sem falhar.

### Backup e recuperação (runbook)

Agendar e guardar backups fora do servidor é uma **ação de infraestrutura humana**. O procedimento mínimo é:

1. **Base de dados** (diário, fora do servidor):

```bash
mkdir -p /var/backups/aoda
pg_dump "$DATABASE_URL" --format=custom --no-owner \
  --file="/var/backups/aoda/aoda-$(date +%F-%H%M).dump"
```

2. **Uploads** (diário):

```bash
tar -czf "/var/backups/aoda/uploads-$(date +%F).tar.gz" -C /var/www/aoda-store uploads
```

3. **Verificação** (semanal): confirma que o dump é legível com `pg_restore --list <ficheiro>` e testa um restore real numa base temporária.

4. **Retenção sugerida**: 7 diários, 4 semanais e 3 mensais, com pelo menos uma cópia fora do VPS.

5. **Restore** (com a aplicação parada): cria uma base vazia, corre `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <ficheiro>`, restaura a pasta `uploads/`, corre `pnpm db:migrate` para confirmar que o schema está atualizado e arranca com `pnpm start`.

6. Define com o negócio o **RPO/RTO** aceitável. Sem um agendamento configurado, o RPO é indefinido.

Nunca guardes dumps com dados de clientes no repositório Git nem dentro de `uploads/`.

### Recuperação de password

Não existe reset self-service público porque não há canal de email configurado. O fluxo administrativo seguro é:

```bash
pnpm exec tsx server/resetPassword.ts "email@exemplo.com" "nova-palavra-passe-com-8+"
```

O comando atualiza o hash e revoga as sessões ativas desse utilizador. A recuperação self-service por email fica como decisão pendente até existir um provedor de email.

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
| Catálogo devolve erro em produção | BD indisponível | Verificar `/api/health`; não há fallback falso |
