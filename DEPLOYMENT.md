# AODA — Guia de produção

> **Documento histórico (2026-11-22).** Refere-se à arquitetura antiga com Supabase Auth/Storage/MFA, comprovativos e dados bancários, que já não existem no código. Para o estado atual usa o [`README.md`](README.md).

Documento de referência para colocar a AODA Store em produção. Passos operacionais, variáveis de ambiente, configurações de deploy, migrações do Supabase e monitorização.

---

## 1. Pré-requisitos

- Node.js 20+ e pnpm 9+
- Um projeto Supabase (Postgres + Auth + Storage)
- Um domínio próprio com HTTPS (ex.: `aoda-store.com`)
- Servidor VPS (Ubuntu/Debian) ou serviço gerenciado de contentores com suporte a Node.js

---

## 2. Variáveis de ambiente

Copia `.env.local.example` para `.env.local` e preenche os valores reais. **Nunca** commitas `.env.local` (está no `.gitignore`).

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Sim | URL público do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Sim | Chave anon (pública, usada no browser) |
| `SUPABASE_URL` | Sim | URL do servidor Supabase |
| `SUPABASE_ANON_KEY` | Sim | Chave anon do servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | Chave service role — **nunca expor no frontend** |
| `SUPABASE_STORAGE_BUCKET` | Não | Bucket de imagens de produtos (default: `product-images`) |
| `VITE_WHATSAPP_NUMBER` | Sim (checkout) | Número público de WhatsApp (`244900000000`) |
| `VITE_BANK_NAME` | Sim (checkout) | Banco público (`Banco Atlântico`) |
| `VITE_BANK_ACCOUNT_HOLDER` | Sim (checkout) | Titular da conta pública (`Stefanio Elisandro Suluka Costa`) |
| `VITE_BANK_IBAN` | Sim (checkout) | IBAN público oficial (`AO06005500005258779510183`) |
| `DATABASE_URL` | Sim em produção | Ligação Postgres direta / pooler Supabase (porta 5432 ou 6543) |
| `NODE_ENV` | Sim em produção | Define o ambiente (`production` em live) |
| `PORT` | Sim em produção | Porta do servidor Node (default: `3001`) |
| `TRUST_PROXY` | Sim em produção | `1` quando há proxy/reverse proxy à frente (Nginx/Caddy/Cloudflare) |
| `CORS_ALLOWED_ORIGINS` | Sim em produção | Origens permitidas, separadas por vírgulas (ex.: `https://aoda-store.com`) |
| `RATE_LIMIT_PER_MINUTE` | Não | Limite por minuto (default: `500`, `/api/health` tem bypass) |
| `TWILIO_ACCOUNT_SID` | Não | Notificações WhatsApp (Twilio) |
| `TWILIO_AUTH_TOKEN` | Não | Token de autenticação da API Twilio |
| `TWILIO_WHATSAPP_FROM` | Não | Número WhatsApp remetente Twilio |
| `OWNER_WHATSAPP_TO` | Não | Número de WhatsApp do estúdio para receber alertas |
| `TWILIO_CONTENT_SID_NEW_ORDER` | Não | Template aprovado para nova encomenda (ContentSid) |
| `TWILIO_CONTENT_SID_LOW_STOCK` | Não | Template aprovado para stock baixo |
| `TWILIO_CONTENT_SID_PROOF` | Não | Template aprovado para comprovativo recebido |

> [!IMPORTANT]
> As variáveis bancárias e de WhatsApp são públicas e exibidas ao cliente no checkout. Chaves secretas como `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` e `TWILIO_AUTH_TOKEN` residem exclusivamente no servidor e nunca são empacotadas no bundle cliente.

---

## 3. Base de dados e Migrações (Supabase)

As migrações aplicam-se no **SQL Editor** do painel do Supabase, rigorosamente na seguinte ordem sequencial:

1. `drizzle/0004_supabase_migration.sql` — schema inicial Postgres (`profiles`, `inventory_products`, `orders`, `order_items`, `favorites`, RLS inicial). *(Nota: `0000–0003` são legados e não devem ser executados).*
2. `drizzle/0005_orders_management.sql` — novos estados de encomenda, `payment_proof_path`, `idempotency_key` e auditoria.
3. `drizzle/0006_categories.sql` — tabela `categories`, seed das 5 categorias oficiais (`T-shirts`, `Casacos`, `Acessórios`, `Objetos`, `Edições`), chave estrangeira `category_id` e RLS.
4. `drizzle/0007_admin_operations.sql` — auditoria administrativa, definições da loja (`store_settings`) e regras operacionais.
5. `drizzle/0008_fix_admin_role_guard.sql` — função de segurança para verificação do perfil de administrador (`is_admin()`).
6. `drizzle/supabase_production_setup.sql` — criação de buckets no Storage (`product-images` público, `payment-proofs` privado), políticas rigorosas de acesso e bloco para promoção do primeiro administrador.

### Promover o primeiro administrador

No ficheiro `drizzle/supabase_production_setup.sql`, descomenta o bloco final, substitui o endereço de e-mail pelo teu e executa no SQL Editor:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = (
  SELECT id FROM auth.users WHERE email = 'teu-email@exemplo.com' LIMIT 1
);
```

---

## 4. Health Check e Keep-Alive do Supabase

### Endpoint `/api/health`

O servidor disponibiliza um endpoint público em `/api/health` que:
- Executa uma query real à base de dados (`SELECT 1`).
- Devolve código **200** (`status: "ok"`, `database: "connected"`) quando o Postgres responde.
- Devolve código **503** (`status: "degraded"|"error"`, `database: "disconnected"`) se a ligação falhar.
- **Bypassa o rate-limiter**, permitindo monitorização contínua a cada 1–5 minutos por ferramentas externas (ex.: UptimeRobot, Better Stack).

### Prevenir a pausa do Supabase Free

Projetos no plano gratuito do Supabase são pausados após ~7 dias sem atividade. Para evitar isto:
1. **Opção recomendada**: Supabase Pro (projetos pagos nunca são pausados).
2. **Opção automatizada**: Configurar a secret `APP_HEALTH_URL` no GitHub (ex.: `https://aoda-store.com/api/health`). O workflow `.github/workflows/keepalive.yml` faz ping ao endpoint 3 vezes ao dia (06:00, 14:00, 22:00 UTC), gerando tráfego real na base de dados.

---

## 5. Deploy em VPS (systemd / PM2 / Nginx)

Os modelos de configuração estão disponíveis na pasta `deploy/`:

### 5.1. Systemd (Recomendado para servidores Linux dedicados)

1. Copia `deploy/systemd/aoda-store.service` para `/etc/systemd/system/aoda-store.service`:
   ```bash
   sudo cp deploy/systemd/aoda-store.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable aoda-store
   sudo systemctl start aoda-store
   ```
2. Verificar o estado:
   ```bash
   sudo systemctl status aoda-store
   journalctl -u aoda-store -f
   ```

### 5.2. PM2 (Alternativa)

1. Instalar o PM2 globalmente: `pnpm add -g pm2`
2. Iniciar a aplicação usando `deploy/ecosystem.config.cjs`:
   ```bash
   pm2 start deploy/ecosystem.config.cjs
   pm2 save
   pm2 startup
   ```

### 5.3. Nginx Reverse Proxy

1. Copia `deploy/nginx.conf` para `/etc/nginx/sites-available/aoda-store` e ativa o site:
   ```bash
   sudo ln -s /etc/nginx/sites-available/aoda-store /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl reload nginx
   ```
2. O ficheiro já inclui:
   - Redirecionamento HTTP para HTTPS.
   - Suporte a HTTP/2 e TLS 1.2 / 1.3.
   - `client_max_body_size 15M` (adequado para uploads de fotos de produtos até 8 MB e comprovativos até 5 MB).
   - Rota direta para `/api/health`.

---

## 6. Build e Testes Locais

Para compilar e testar num computador novo ou ambiente de CI/CD:

```bash
# 1. Instalação limpa
rm -rf node_modules
pnpm install --frozen-lockfile

# 2. Verificação de tipos TypeScript
pnpm check

# 3. Testes unitários e de integração
pnpm test

# 4. Compilação do cliente Vite e servidor Node
pnpm build

# 5. Execução em produção
NODE_ENV=production node dist/index.js
```

---

## 7. Notificações do Dono (WhatsApp)

A AODA integra envio assíncrono e não-bloqueante de alertas por WhatsApp:
- **Nova encomenda** criada com sucesso (`idempotency_key` garante envio único).
- **Comprovativo anexado** pelo cliente.
- **Stock reduzido** abaixo do limite operacional configurado.

Caso as credenciais do Twilio não estejam presentes, o sistema mantém todas as operações de compra e registo funcionais, emitindo logs estruturados no console.
