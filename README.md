# AODA Store

Loja editorial AODA: React 19 + Vite no frontend, Express + tRPC no backend, PostgreSQL/Supabase para dados, autenticação e storage, com notificações WhatsApp opcionais via Twilio.

- Análise de segurança, sessões e painéis: [`docs/ANALISE_SEGURANCA_E_PAINES.md`](docs/ANALISE_SEGURANCA_E_PAINES.md)
- Configuração detalhada do Supabase: [`docs/SETUP_SUPABASE.md`](docs/SETUP_SUPABASE.md)
- Checklist histórico de produção: [`README_PRODUCTION.md`](README_PRODUCTION.md) e [`DEPLOYMENT.md`](DEPLOYMENT.md)

> Este README é a fonte canónica de deploy. Os documentos históricos têm ordens de migration divergentes; siga apenas a ordem descrita aqui.

## 1. Arquitetura

```text
Browser (React/Vite)  --/api/trpc (Bearer JWT)-->  Express + tRPC (Node)
        |                                              |
        | VITE_* (público)                             | SUPABASE_* / DATABASE_URL (privado)
        v                                              v
Supabase Auth + Storage                        PostgreSQL (Supabase) + Twilio
```

- `pnpm dev` arranca Vite em middleware mode pelo servidor Express (`server/_core/index.ts`).
- `pnpm build` gera `dist/public` (frontend) e `dist/index.js` (servidor).
- `pnpm start` serve o bundle e a API na porta `PORT` (por omissão 3001; em produção use 3000).
- O SPA fallback é feito pelo Express; não é necessário configurar rewrites numa VPS.
- O rate limiter e a idempotência em memória exigem **um processo Node contínuo**.Não use `server/index.ts` — ele não regista tRPC nem os headers de segurança.

## 2. Pré-requisitos

- Node.js 20+ e pnpm 10 (`corepack enable`).
- Projeto Supabase (Free ou superior).
- Domínio próprio com DNS acessível e um servidor VPS/container com porta 80/443 livres.
- Opcional: conta Twilio com número WhatsApp aprovado e templates aprovados.

## 3. Variáveis de ambiente

Copie `.env.local.example` para `.env.local` e preencha. `.env.local` está no `.gitignore` — **nunca o commite**.

| Variável | Onde é usada | Obrigatória em produção | Notas |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | browser | sim | Vão para o bundle; a anon key é pública, protegida por RLS |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | servidor | sim (podem derivar das `VITE_*`) | Validação de JWT via `auth.getUser` |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor | sim para admin/uploads | Nunca usar em variáveis `VITE_*` |
| `SUPABASE_STORAGE_BUCKET` | servidor | não | Default `product-images` |
| `SUPABASE_PAYMENT_BUCKET` | servidor | não | Default `payment-proofs` (bucket privado) |
| `DATABASE_URL` | servidor/Drizzle | sim | Use o **pooler** (`aws-0-<regiao>.pooler.supabase.com:5432`), não a ligação directa |
| `NODE_ENV`, `PORT` | servidor | sim / não | `NODE_ENV=production`, `PORT=3000` |
| `CORS_ALLOWED_ORIGINS` | servidor | sim | Origem exata, ex.: `https://www.seu-dominio.com`; múltiplas separadas por vírgula; `*` é rejeitado |
| `TRUST_PROXY` | servidor | recomenda-se `1` atrás de proxy | Define quantos hops de proxy são confiáveis para `req.ip` |
| `RATE_LIMIT_PER_MINUTE` | servidor | não | Default 500; agora usa `req.ip`, não `X-Forwarded-For` do cliente |
| `ADMIN_MFA_REQUIRED` | servidor | não | `true` (default): exige `aal2` se o admin tiver 2FA; `required`: exige fator + `aal2`; `false`: desativado |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `OWNER_WHATSAPP_TO` | servidor | não | Sem eles, as notificações ficam em log |
| `TWILIO_CONTENT_SID_NEW_ORDER`, `..._LOW_STOCK`, `..._PROOF`, `..._CUSTOMER_STATUS` | servidor | não | Templates aprovados; o último é usado em mudanças de estado |
| `VITE_WHATSAPP_NUMBER`, `VITE_BANK_NAME`, `VITE_BANK_ACCOUNT_HOLDER`, `VITE_BANK_IBAN` | browser | não | Fallbacks públicos do checkout |
| `VITE_ANALYTICS_ENDPOINT`, `VITE_ANALYTICS_WEBSITE_ID` | browser | não | Se vazios, remova o script de analytics de `client/index.html` |

Validação automática: `validateServerEnvironment()` em `server/_core/env.ts` falha o arranque se `DATABASE_URL`/`CORS_ALLOWED_ORIGINS` estiverem ausentes em produção ou se as origens não forem URLs http(s). O log `[Server Init]` mostra apenas booleanos — nunca valores.

```bash
cp .env.local.example .env.local
chmod 600 .env.local
pnpm exec tsx server/diagnose.ts   # mostra presença/ausência das chaves, sem revelar valores
```

## 4. Configuração do Supabase

### 4.1 Projeto, chaves e ligação

1. Crie o projeto em <https://supabase.com> e anote Project URL, anon key e service role key (Settings → API).
2. Em Database → Connection pooling, copie a string do **Transaction pooler** para `DATABASE_URL`. O código usa `prepare: false`, compatível com esse modo.
3. Em Authentication → URL Configuration, adicione às **Redirect URLs**:
   - `https://www.seu-dominio.com/login`
   - `http://localhost:3001/login` (desenvolvimento)
4. Em Authentication → Providers → Email, confirme se a confirmação de e-mail está ativada. A tela `/login` trata ambos os casos.

### 4.2 Base de dados — ordem das migrations

Aplique os SQL nesta ordem, no SQL Editor do Supabase:

```text
drizzle/0004_supabase_migration.sql
drizzle/0005_orders_management.sql
drizzle/0006_categories.sql
drizzle/0007_admin_operations.sql
drizzle/supabase_production_setup.sql
drizzle/0008_fix_admin_role_guard.sql   # corrige o guard de role; obrigatório
```

**Não execute `0000`–`0003`**: são restos de um esquema MySQL antigo. A migration 0008 é idempotente e pode ser reaplicada.

Verificação rápida:

```sql
select tablename from pg_tables where schemaname = 'public' order by 1;
select policyname, tablename from pg_policies where schemaname = 'public' order by 2, 1;
select tgname from pg_trigger where not tgisinternal;
```

### 4.3 Storage

| Bucket | Visibilidade | Conteúdo |
| --- | --- | --- |
| `product-images` | público | Imagens de produtos/categorias em `products/...` |
| `payment-proofs` | privado | Comprovativos em `orders/<orderId>/<segredo>`; leitura por signed URL de 1 h |

`supabase_production_setup.sql` cria os buckets e as policies. Confirme em Storage → Policies que:

- `product-images`: leitura pública; insert/update/delete apenas admin.
- `payment-proofs`: leitura apenas dono/admin; **sem** policies de insert para `anon`/`authenticated` (o upload passa pelo service role).

### 4.4 Promover o primeiro administrador

Depois de criar a conta pela aplicação:

```sql
update public.profiles set role = 'admin' where email = 'seu-email@exemplo.com';

select id, email, role from public.profiles where role = 'admin';
```

A migration 0008 permite escrita pelo backend/SQL Editor e continua a bloquear escalada de privilégios via API pública. O usuário deve **terminar sessão e entrar novamente** para recarregar a role. Para revogar: `update public.profiles set role = 'client' where email = '...';`.

### 4.5 Autenticação e 2FA

- O frontend usa PKCE e `onAuthStateChange` para detectar `PASSWORD_RECOVERY`.
- O backend valida o access token com `supabaseAuth.auth.getUser()` em cada request.
- O envio de código 2FA na `/admin` usa `supabase.auth.mfa.challenge/verify`.
- Com `ADMIN_MFA_REQUIRED=required`, configure o fator TOTP em **Estúdio → Definições → Segurança** antes de reiniciar, para não bloquear os administradores.

## 5. Build e arranque local

```bash
pnpm install
pnpm check        # TypeScript
pnpm test         # Vitest
pnpm build        # dist/public + dist/index.js
pnpm dev          # desenvolvimento em http://localhost:3001
```

Em produção, depois do build: `pnpm start`. Confirme no log:

```text
[server] [Server Init] { isProduction: true, hasDatabaseUrl: true, hasSupabaseUrl: true, hasServiceRoleKey: true }
[server] Server running on http://localhost:3000/
```

## 6. Colocar em domínio próprio (VPS/container)

### 6.1 DNS e TLS

1. Crie um registo **A** (IPv4 do servidor) ou **CNAME** para `www.seu-dominio.com`.
2. Termine TLS no proxy (Nginx/Caddy) com Let's Encrypt.
3. O Node continua a escutar apenas em `127.0.0.1:3000` — não o exponha directamente.

Exemplo Nginx (`/etc/nginx/sites-available/aoda-store`):

```nginx
server {
    listen 80;
    server_name www.seu-dominio.com seu-dominio.com;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://www.seu-dominio.com$request_uri; }
}

server {
    listen 443 ssl http2;
    server_name www.seu-dominio.com;

    ssl_certificate     /etc/letsencrypt/live/www.seu-dominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/www.seu-dominio.com/privkey.pem;

    client_max_body_size 12m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

Equivalente em Caddy:

```caddyfile
www.seu-dominio.com {
    reverse_proxy 127.0.0.1:3000
    request_body {
        max_size 12MB
    }
}
```

Depois de validar o certificado: `sudo certbot --nginx -d www.seu-dominio.com` (se usar Nginx) e `systemctl enable --now certbot.timer`.

### 6.2 Variáveis ligadas ao domínio

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
CORS_ALLOWED_ORIGINS=https://www.seu-dominio.com
```

Se a aplicação for servida no mesmo domínio da API, o CORS é apenas uma camada extra — mas `CORS_ALLOWED_ORIGINS` é obrigatório em produção e deve conter a origem exata (com `https://`, sem barra final).

Substitua também os valores fixos do domínio:

- `client/index.html` — `og:url`, `og:image`, `twitter:image`, `canonical`;
- `client/public/robots.txt`, `sitemap.xml`, `llms.txt`;
- URLs de redirecionamento configuradas no Supabase (seção 4.1).

### 6.3 Processo com systemd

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
sudo systemd-analyze verify /etc/systemd/system/aoda-store.service
sudo systemctl daemon-reload
sudo systemctl enable --now aoda-store
sudo systemctl status aoda-store
journalctl -u aoda-store -f
```

Defina `NODE_ENV=production` no `EnvironmentFile` (o `package.json` já define `NODE_ENV=production` no script `start`). Faça deploy com `git pull && pnpm install --frozen-lockfile && pnpm check && pnpm test && pnpm build && sudo systemctl restart aoda-store`.

### 6.4 Vercel / Netlify / serverless

Não são suportados "tal como está": a API tRPC, o rate limiter em memória, o `supabaseAdmin` e o Twilio precisam de um processo Node contínuo. Para serverless seria necessário:

1. separar o build do frontend (Vite) e as rotas tRPC como functions;
2. reescrever `/* → /index.html` e fazer proxy de `/api/trpc/*`;
3. trocar o rate limiter/idempotência em memória por Redis/Upstash;
4. configurar todas as variáveis no painel da plataforma e repetir os passos de domínio/Supabase acima.

Atualmente não existem `vercel.json`, `netlify.toml` ou `Dockerfile` no repositório.

## 7. Verificação pós-deploy

1. `curl -I https://www.seu-dominio.com/` → 200 e headers `Content-Security-Policy`, `X-Frame-Options`.
2. Abrir `/login`: entrar, criar conta, "esqueci a palavra-passe" receber e-mail e definir nova senha.
3. Ir a `/account`: ver perfil e encomendas; favoritos persistem após logout/login.
4. Fazer um pedido de teste em `/checkout`, anexar comprovativo e confirmar no bucket privado.
5. Promover a conta de teste a admin via SQL, fazer logout/login e abrir `/admin`.
6. Em `/admin`: verificar as oito abas, criar uma peça de teste, alterar stock, mudar o estado de uma encomenda e consultar Auditoria.
7. Confirmar notificações WhatsApp (se Twilio configurado) e templates.
8. Verificar no log que não há `[Context DB Error]`, `[DB Warning]` ou 429 inesperados.

## 8. Operação e segurança

- Faça backup regular do Postgres (Supabase Database → Backups) e teste o restore.
- Rotacione `SUPABASE_SERVICE_ROLE_KEY`, `TWILIO_AUTH_TOKEN` e a senha de `DATABASE_URL` periodicamente e após qualquer partilha de `.env.local`.
- Renove certificados automaticamente; monitorize o serviço systemd e o endpoint da home.
- Nunca exponha `SUPABASE_SERVICE_ROLE_KEY` ou `DATABASE_URL` em variáveis `VITE_*` nem as commite. Auditoria:

```bash
grep -R "sb_secret_\|postgresql://" dist/ || true
git log --all -- .env.local
```

- A sessão do browser é um JWT Supabase em `localStorage` enviado como `Bearer`; não há cookie de sessão em uso. `Access-Control-Allow-Credentials` foi removido e o helper `server/_core/cookies.ts` não é usado.

## 9. Resolução de problemas

| Sintoma | Causa provável | Acção |
| --- | --- | --- |
| `Missing required environment variable: CORS_ALLOWED_ORIGINS` | Variável ausente em produção | Definir origem http(s) exata |
| `CORS_ALLOWED_ORIGINS deve conter apenas origens http(s) válidas` | Valor `*`, `localhost:3001` sem protocolo ou domínio sem `https://` | Corrigir `.env.local` |
| Login funciona, mas `/admin` diz "perfil Cliente" | Role não promovida ou token antigo | Aplicar 0008, rodar o `update` de role, logout/login |
| "Não foi possível confirmar a tua permissão" no estúdio | `auth.me` falhou (DB/RLS) | Ver logs `[Context DB Error]`, refetch pelo botão, corrigir RLS |
| Reset de senha não define nova senha | Redirect URL não autorizada no Supabase | Adicionar `https://www.seu-dominio.com/login` às Redirect URLs |
| `ENOTFOUND` / IPv6 ao ligar ao DB | Ligação directa em rede sem IPv6 | Usar o pooler em `DATABASE_URL` |
| `new row violates row-level security policy` | Policies 0004–0008 não aplicadas na ordem | Reaplicar a ordem da seção 4.2 |
| 403/429 no browser após domínio novo | `CORS_ALLOWED_ORIGINS` ou `TRUST_PROXY` incorrectos | Ajustar env e reiniciar o serviço |
| Página em branco em rotas como `/admin` | Proxy sem SPA fallback | Confirmar `proxy_pass` para o Node (não directo para `dist/public`) |
