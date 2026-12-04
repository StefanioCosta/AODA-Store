# 🚀 Setup Supabase — AODA Store

> **Documento obsoleto.** O código atual não usa Supabase SDK/Auth/Storage. Podes usar um PostgreSQL alojado no Supabase apenas como base de dados através de `DATABASE_URL`, mas não precisas de chaves Supabase nem de configurar Auth/Storage. Para o estado atual usa o [`README.md`](../README.md).

Guia completo para configurar Supabase no projeto. Este documento consolida os passos, validações de segurança e troubleshooting.

---

## ✅ Checklist de Configuração

### 1. Criar Projeto Supabase
- [ ] Ir para https://supabase.com
- [ ] Criar novo projeto (ou usar projeto existente)
- [ ] Copiar `Project URL` e `Anon Key` de **Settings → API**
- [ ] Copiar `Service Role Key` de **Settings → API** (⚠️ guardar com segurança)

### 2. Configurar Variáveis de Ambiente
```bash
# Copiar template
cp .env.local.example .env.local

# Editar .env.local com as credenciais de Supabase (ver exemplo abaixo)
```

**`.env.local` — Estrutura obrigatória:**
```env
# Frontend (público no bundle)
VITE_SUPABASE_URL=https://SEU_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_REDACTED

# Servidor (privado, nunca expor)
SUPABASE_URL=https://SEU_PROJECT.supabase.co
SUPABASE_ANON_KEY=sb_publishable_REDACTED
SUPABASE_SERVICE_ROLE_KEY=sb_secret_REDACTED
DATABASE_URL=postgresql://postgres.SEU_PROJECT:REDACTED@aws-0-REGIAO.pooler.supabase.com:5432/postgres
```

| Variável | Origem Supabase | Exposição | Notas |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Settings → API → Project URL | ✅ Frontend | Pública, safe no bundle |
| `VITE_SUPABASE_ANON_KEY` | Settings → API → `anon` | ✅ Frontend | Chave de cliente, limitada por RLS |
| `SUPABASE_URL` | Settings → API → Project URL | ❌ Server only | Fallback para servidor |
| `SUPABASE_ANON_KEY` | Settings → API → `anon` | ❌ Server only | Fallback para servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Settings → API → `service_role` | ⛔ **Never expose** | Acesso total; guardar em segredo |
| `DATABASE_URL` | Settings → Database → Connection string (pooling) | ❌ Server only | Permite ligações diretas ao PostgreSQL |
| `SUPABASE_STORAGE_BUCKET` | Storage → Buckets | ❌ Server only | Bucket para uploads (padrão: `product-images`) |

### 3. Criar Storage Bucket
- [ ] Ir para **Storage → Buckets**
- [ ] Criar novo bucket chamado `product-images` (ou valor de `SUPABASE_STORAGE_BUCKET`)
- [ ] Deixar como **Public** para imagens servidas via CDN (ativar RLS depois se necessário)

### 4. Executar Migração SQL
- [ ] Ir para **SQL Editor** no Supabase Dashboard
- [ ] Executar, por ordem, `drizzle/0004_supabase_migration.sql`, `drizzle/0005_orders_management.sql`, `drizzle/0006_categories.sql`, `drizzle/0007_admin_operations.sql`, `drizzle/supabase_production_setup.sql` e `drizzle/0008_fix_admin_role_guard.sql` (não executar `0000`–`0003`, que são legado MySQL)
- [ ] Colar cada ficheiro no SQL Editor e executar
- [ ] Verificar que todas as tabelas, funções, policies e triggers foram criados

**Tabelas criadas:**
- `public.profiles` — utilizadores com roles
- `public.inventory_products` — catálogo de produtos
- `public.favorites` — favoritos por utilizador
- `public.orders` — encomendas
- `public.order_items` — itens das encomendas
- `public.categories` — categorias editáveis
- `public.order_status_history` — histórico de estados
- `public.admin_audit_logs` — auditoria administrativa
- `public.customer_notifications` — envios ao cliente
- `public.store_settings` — regras comerciais configuráveis

### 5. Criar Primeira Conta Admin
```bash
# 1. Ir para Supabase Auth → Users
# 2. Criar novo utilizador ou copiar email
# 3. Ir para SQL Editor e executar:

update public.profiles 
set role = 'admin' 
where email = 'seu_email@exemplo.com';
```

A migration `0008_fix_admin_role_guard.sql` é necessária para que este `update` funcione. Após a promoção, termina sessão e entra novamente para recarregar a role.

### 5.1 Ativar 2FA do administrador (recomendado)
- [ ] Iniciar sessão no estúdio e abrir **Definições → Autenticação em dois passos**
- [ ] Ler o QR com Google Authenticator, Authy ou 1Password
- [ ] Confirmar o código de 6 dígitos
- [ ] Com 2FA ativo, o servidor exige uma sessão `aal2` para qualquer chamada administrativa
- [ ] `ADMIN_MFA_REQUIRED=true` (padrão) exige `aal2` apenas se o admin tiver fator inscrito; `required` exige fator inscrito **e** `aal2`; `false` desativa a exigência (não recomendado em produção)

### 6. Testar Ligação Local
```bash
# Instalar dependências
pnpm install

# Validar TypeScript
pnpm check

# Iniciar servidor (vai carregar .env.local)
pnpm dev
```

Se vir mensagens como:
```
[Server Init] {
  isProduction: false,
  hasDatabaseUrl: true,
  hasSupabaseUrl: true,
  hasServiceRoleKey: true,
}
```

✅ Configuração de ambiente está correta!

---

## 🔒 Segurança — Verificar

### ✅ O que está protegido
- **`.env.local` em `.gitignore`** — não será commitido
- **`VITE_*` exposto ao bundle** — mas apenas chaves anónimas
- **`SUPABASE_SERVICE_ROLE_KEY` nunca no bundle** — carregado apenas no servidor
- **RLS ativado** em todas as tabelas — cada utilizador vê apenas os seus dados
- **Políticas de acesso criadas automaticamente** na migração SQL

### ⚠️ Verificar antes de deploy
```bash
# 1. Confirmar que .env.local não está no git
git status | grep ".env.local"  # Não deve aparecer

# 2. Confirmar que SERVICE_ROLE_KEY não está em nenhum ficheiro TypeScript
grep -r "SUPABASE_SERVICE_ROLE_KEY" client/src/
# Não deve retornar nada (server/ está OK, é privado)

# 3. Confirmar que bucket product-images existe e está public
# Ir a Supabase → Storage → Buckets

# 4. Confirmar que storage.ts só é usado no servidor
grep -r "storagePut\|supabaseAdmin" client/src/
# Não deve retornar nada
```

---

## 🧪 Testar Funcionalidades

### Teste 1: Autenticação (Frontend)
1. Abrir http://localhost:3001/auth
2. Registar nova conta (email + password)
3. Verificar que login funciona e redireciona para home

**Se falhar:**
- Confirmar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no `.env.local`
- Confirmar que Supabase Auth está ativado no projeto
- Ver console do navegador para erros específicos

### Teste 2: Base de Dados (Server)
```bash
# Terminal — rodar teste de conexão
pnpm dev

# Em outro terminal, chamar uma rota tRPC autenticada
curl -X POST http://localhost:3001/api/trpc/cart.list \
  -H "Content-Type: application/json" \
  -d '{"json":null}'
```

**Se falhar:**
- Confirmar `DATABASE_URL` tem formato correto
- Confirmar que PostgreSQL está acessível (testar IPv4 vs IPv6)
- Ver logs do servidor para erro específico de conexão

### Teste 3: Upload de Imagens (Server Admin)
1. Fazer login como admin
2. Ir para Admin → Produtos
3. Upload de imagem
4. Verificar que imagem aparece em Supabase Storage

**Se falhar:**
- Confirmar `SUPABASE_SERVICE_ROLE_KEY` está preenchido
- Confirmar bucket `product-images` existe e é public
- Ver logs para erro de Upload

---

## 🐛 Troubleshooting

### "VITE_SUPABASE_URL não configurado"
```
❌ Auth page mostra: "Configura VITE_SUPABASE_URL..."
```
**Solução:**
1. Confirmar que `.env.local` tem `VITE_SUPABASE_URL`
2. Confirmar que dev server foi reiniciado após editar `.env.local`
3. Ver console do navegador (F12) para confirmar valor em `import.meta.env.VITE_SUPABASE_URL`

### "DATABASE_URL não configurado" (server)
```
⚠️ [Server Init] hasDatabaseUrl: false
```
**Solução:**
1. Confirmar que `.env.local` tem `DATABASE_URL`
2. Confirmar formato: `postgresql://USER:PASS@HOST:5432/DATABASE`
3. Testar ligação direta:
   ```bash
   psql "postgresql://postgres:REDACTED@\1   ```

### "Ligação IPv6 bloqueada"
```
❌ Erro: "connect ENOTFOUND db.SEU_PROJECT.supabase.co"
```
**Solução:**
1. Usar connection pooler: Settings → Database → Connection string → **Pooling mode**
2. Copiar URL de pooling (`aws-0-*.pooler.supabase.com`)
3. Usar em `DATABASE_URL`

### "RLS nega acesso"
```
❌ Erro: "new row violates row-level security policy"
```
**Solução:**
1. Confirmar que trigger `on_auth_user_created` criou `profiles` entry
2. Confirmar que `auth.uid()` retorna ID correto (ver SQL):
   ```sql
   select auth.uid();
   ```
3. Verificar policies em cada tabela (SQL Editor → Policies)

---

## 📋 Ficheiros Relacionados

| Ficheiro | Propósito |
|---|---|
| [.env.local.example](env.local.example) | Template de variáveis de ambiente |
| [.env.local](.env.local) | Configuração real (gitignore, nunca commitar) |
| [drizzle/0004_supabase_migration.sql](drizzle/0004_supabase_migration.sql) | Migração SQL completa |
| [client/src/lib/supabase.ts](client/src/lib/supabase.ts) | Cliente Supabase (frontend) |
| [server/supabase.ts](server/supabase.ts) | Clientes Supabase (servidor) |
| [server/storage.ts](server/storage.ts) | Upload de imagens |
| [server/_core/context.ts](server/_core/context.ts) | Autenticação tRPC |
| [README.md](README.md) | Documentação principal |

---

## ✨ Próximos Passos

1. ✅ [x] `.env.local` preenchido com Supabase
2. ✅ [x] Migração SQL executada
3. ✅ [x] Bucket `product-images` criado
4. ✅ [x] Primeira conta admin criada
5. [ ] Testar autenticação (login/register)
6. [ ] Testar favoritos
7. [ ] Testar encomendas
8. [ ] Testar upload de imagens
9. [ ] Deploy em produção

---

**Dúvidas?** Ver [DIAGNOSTICO_CONECTIVIDADE.md](DIAGNOSTICO_CONECTIVIDADE.md) para troubleshooting de rede e [AODA Store — Auditoria e migração para Supabase.md](AODA%20Store%20—%20Auditoria%20e%20migração%20para%20Supabase.md) para visão arquitetural.
