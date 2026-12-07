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
| `APP_BASE_URL` | servidor | sim em produção | URL pública usada nos links de recuperação de palavra-passe (sem barra final) |
| `RESEND_API_KEY` | servidor | sim para reset por email | Chave da API Resend. Sem esta variável, o pedido fica registado mas não envia email |
| `EMAIL_FROM` | servidor | sim para reset por email | Remetente verificado no Resend (ex.: `AODA <no-reply@aoda-store.com>`) |
| `AUTO_SEED_INVENTORY` | servidor | não | `false` por omissão. `true` corre seed idempotente no arranque |
| `CSP_SCRIPT_SRC` / `CSP_CONNECT_SRC` | servidor | não | Origens extra para CSP (ex.: analytics externo), separadas por vírgula |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO` | servidor | não | Sem estas, as notificações ficam em log |
| `TWILIO_CONTENT_SID_NEW_ORDER`, `..._LOW_STOCK`, `..._CUSTOMER_STATUS` | servidor | não | Templates aprovados usados nos envios |
| `VITE_WHATSAPP_NUMBER` | browser (build) | não | Número público usado no checkout (`244956308694`). Embutido no build pelo Vite: alterá-lo exige novo deploy/build |
| `VITE_ANALYTICS_ENDPOINT`, `VITE_ANALYTICS_WEBSITE_ID` | browser (build) | não | Se vazios, o script de analytics não é carregado. Se externos, adiciona a origem a `CSP_SCRIPT_SRC`/`CSP_CONNECT_SRC` |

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

O baseline `drizzle/0000_baseline.sql` e as migrações seguintes (incluindo `0001_dizzy_paladin.sql` para `password_reset_tokens`) criam todas as tabelas, enums, índices e FKs do schema atual (`drizzle/schema.ts`). O journal ativo (`drizzle/meta/_journal.json`) reflete exatamente estas migrações.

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

## 6. Deploy no Render (oficial)

O alvo oficial de staging/produção é o **Render**, definido no Blueprint [`render.yaml`](render.yaml) (Web Service Node + Render PostgreSQL 16 + disco persistente).

### 6.1 Blueprint (`render.yaml`) ou criação manual

1. No Dashboard do Render, cria um Blueprint ligado ao repositório (ou cria manualmente o Web Service e o PostgreSQL 16).
2. O Blueprint configura automaticamente:
   - `buildCommand`: `corepack enable && pnpm install --frozen-lockfile && pnpm build`
   - `preDeployCommand`: `pnpm db:migrate`
   - `startCommand`: `pnpm start` (porta `3001` por omissão)
   - `healthCheckPath`: `/api/health`
   - `initialDeployHook`: `pnpm db:seed` (idempotente, apenas no primeiro deploy)
   - `autoDeployTrigger`: `checksPass`
   - Disco persistente montado em `/var/data` com `UPLOADS_DIR=/var/data/uploads`
   - `TRUST_PROXY=1` e `SESSION_SECRET` gerado pelo Render.
3. **Variáveis a definir/confirmar no Dashboard (ação humana):**
   - `RESEND_API_KEY` (obrigatório para envio de emails de recuperação de palavra-passe) e `EMAIL_FROM` (domínio verificado no Resend).
   - `CORS_ALLOWED_ORIGINS` e `APP_BASE_URL` com as origens exatas `https://...` do domínio final.
   - `VITE_WHATSAPP_NUMBER=244956308694` (embutido no build pelo Vite; se for alterado, é necessário um novo deploy/build).
   - Opcional (Twilio): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO` e `TWILIO_CONTENT_SID_*`.
4. **Domínio personalizado, DNS e SSL:** adiciona o domínio no Render Web Service, aponta os registos DNS (`CNAME`/`ALIAS`) conforme indicado pelo Render e aguarda a emissão automática do certificado TLS/SSL gerido pelo Render.
5. **Instância única:** mantém **1 instância** (`instances: 1`) enquanto o rate limiter e o cache de idempotência em memória não forem migrados para uma store partilhada (ex.: Redis).
6. **Limites alinhados em toda a stack:** Express/tRPC JSON `12mb`, urlencoded `8mb`; upload de imagem validado no servidor até `8MB`.

## 6.2 Deploy secundário / legado (VPS: systemd, PM2 e Nginx)

Estes ficheiros permanecem apenas como caminho secundário para VPS tradicional:

### systemd

O modelo versionado está em `deploy/systemd/aoda-store.service` (utilizador `aoda`, diretório `/var/www/aoda-store`, `dist/index.js`).

```bash
sudo cp deploy/systemd/aoda-store.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now aoda-store
sudo systemctl status aoda-store
journalctl -u aoda-store -f
```

### PM2 (alternativa)

```bash
pnpm add -g pm2
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup
```

Mantém `instances: 1`: o rate limiter e a idempotência são em memória.

### Nginx

Usa `deploy/nginx.conf` (`client_max_body_size 15M` para acomodar payloads base64 até 8MB). A app corre em `127.0.0.1:3001`; o proxy define `X-Forwarded-For` e `X-Forwarded-Proto`. Faça proxy de tudo para o processo Node (incluindo `/api/trpc` e `/uploads`) e garanta que o SPA fallback é feito pelo Express.

### 6.3 Runbook operacional

Ver [`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md) para monitorização, backups/restore, resposta a incidentes, retenção e pedidos de titulares.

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
- Privacidade: política/termos refletem Lei n.º 22/11 (Proteção de Dados Pessoais, Angola) e APD; identificação legal completa (entidade/NIF/endereço) deve ser publicada pelo responsável antes do lançamento público.
- Rotaciona `SESSION_SECRET`, `TWILIO_AUTH_TOKEN`, `RESEND_API_KEY` e a password de `DATABASE_URL` após qualquer partilha de `.env.local`.
- Nunca exponhas `DATABASE_URL`, `SESSION_SECRET`, `RESEND_API_KEY` ou tokens Twilio em variáveis `VITE_*`.
- Confirma que `.env.local` está com `chmod 600` e que `uploads/` não vai para o Git.
- O CI corre `pnpm audit --prod --audit-level=high`; mantém as dependências de produção sem vulnerabilidades conhecidas.
- O workflow `.github/workflows/healthcheck.yml` usa o secret `APP_HEALTH_URL` (ex.: `https://www.seu-dominio.com/api/health`). Sem esse secret, o workflow termina com aviso sem falhar.
- Monitorização: além do healthcheck, configura alertas de uptime/erros no Render (ou serviço externo) e revê logs do serviço após deploy.

### Backup e recuperação (runbook)

Agendar e guardar backups fora do servidor é uma **ação de infraestrutura humana**. No Render, o Postgres pago inclui backups geridos e *point-in-time recovery* (PITR), mas **exports lógicos externos continuam recomendados** (para a BD e para o disco de `uploads/`).

Os scripts locais estão em `scripts/` e gravam por omissão em `backups/` (ignorado pelo Git em `.gitignore`):

1. **Base de dados** (diário, fora do servidor):

```bash
pnpm backup:db   # usa scripts/backup-db.sh, valida com pg_restore --list e aplica retenção (14 dias por omissão)
```

2. **Uploads** (diário):

```bash
pnpm backup:uploads   # usa scripts/backup-uploads.sh (tar.gz de UPLOADS_DIR)
```

3. **Verificação** (semanal): o `backup-db.sh` já valida o dump com `pg_restore --list`, mas testa periodicamente um restore real numa base descartável.

4. **Retenção sugerida**: 7 diários, 4 semanais e 3 mensais, com pelo menos uma cópia encriptada fora do Render/VPS.

5. **Restore** (com a aplicação parada):

```bash
pnpm exec bash scripts/restore-db.sh backups/db/aoda-AAAA-MM-DD_HHMMSS.dump
```

Depois restaura a pasta `uploads/`, corre `pnpm db:migrate` para confirmar que o schema está atualizado e arranca com `pnpm start`.

6. **RPO/RTO**: define com o negócio o **RPO/RTO** aceitável. Sem agendamento configurado fora do Render, o RPO de exports lógicos é indefinido.

Nunca guardes dumps com dados de clientes no repositório Git nem dentro de `uploads/`.

### Dados pessoais e privacidade

- As páginas legais públicas estão em `/privacidade` e `/termos` (com contacto público `aoda.g@outlook.pt` e `+244 956 308 694`).
- O registo de conta e o checkout exigem aceitação explícita dos termos/privacidade; o servidor grava o instante em `terms_accepted_at` (`profiles` e `orders`).
- Antes do lançamento público, o responsável da loja deve confirmar/publicar a identificação legal completa (entidade/NIF e endereço legal) nessas páginas.

### Recuperação de password

1. **Self-service por email (fluxo principal):** o utilizador pede recuperação em `/forgot-password`. O servidor gera um token opaco de 256 bits, guarda apenas o hash SHA-256 em `password_reset_tokens` (validade 30 minutos, uso único, invalida pedidos anteriores pendentes), envia o link via Resend (`RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`) e devolve sempre resposta genérica para evitar enumeração de contas. Ao concluir em `/reset-password`, todas as sessões ativas do utilizador são revogadas.
2. **Fallback administrativo (CLI):**

```bash
pnpm exec tsx server/resetPassword.ts "email@exemplo.com" "nova-palavra-passe-com-8+"
```

O comando atualiza o hash `scrypt` e revoga as sessões ativas desse utilizador. Ao alterar a palavra-passe com sessão iniciada, a aplicação também revoga as restantes sessões e invalida pedidos de recuperação pendentes.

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
