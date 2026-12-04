# 🔐 Validação de Segurança — Supabase + Frontend

> **Documento histórico.** Refere-se à arquitetura antiga com Supabase Auth/Storage. O código atual usa autenticação própria por cookie HttpOnly e armazenamento local em `uploads/`. Para o estado atual usa o [`README.md`](../README.md).

Checklist para garantir que não há vazamento de credenciais sensíveis ao frontend.

---

## ✅ Validações Automáticas

### 1. SERVICE_ROLE_KEY não está no código frontend
```bash
# Verificar que SERVICE_ROLE_KEY não aparece em client/src/
grep -r "SUPABASE_SERVICE_ROLE_KEY" client/src/ && echo "❌ ERRO: encontrado!" || echo "✅ OK"
grep -r "sb_secret_" client/src/ && echo "❌ ERRO: encontrado!" || echo "✅ OK"
grep -r "service_role" client/src/ && echo "❌ ERRO: encontrado!" || echo "✅ OK"
```

### 2. DATABASE_URL não está no frontend
```bash
grep -r "DATABASE_URL" client/src/ && echo "❌ ERRO: encontrado!" || echo "✅ OK"
grep -r "postgresql://" client/src/ && echo "❌ ERRO: encontrado!" || echo "✅ OK"
```

### 3. Apenas VITE_* está no bundle
```bash
# Vite só expõe variáveis que começam com VITE_
echo "Variáveis públicas esperadas:"
grep "VITE_" .env.local | grep -v "^#"
echo ""
echo "Variáveis privadas (nunca devem estar em bundle):"
grep -E "^(SUPABASE_SERVICE_ROLE|DATABASE_URL)" .env.local
```

### 4. .env.local está em .gitignore
```bash
grep -E "\.env|env\.local" .gitignore && echo "✅ OK" || echo "❌ ERRO"
```

### 5. .env.local não foi commitido
```bash
git log --all --name-only | grep -i "\.env\.local" && echo "❌ ERRO: encontrado em git!" || echo "✅ OK"
git status | grep "\.env\.local" && echo "❌ ERRO: staged!" || echo "✅ OK"
```

---

## 📋 Checklist Manual

### Frontend (client/src/)
- [ ] Nenhuma variável `SUPABASE_SERVICE_ROLE_KEY` em código TypeScript
- [ ] Nenhuma chave `sb_secret_*` em código TypeScript
- [ ] Nenhuma `DATABASE_URL` em código TypeScript
- [ ] Apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são usadas
- [ ] Importações de Supabase usam `@supabase/supabase-js` (cliente, não admin)

**Verificar ficheiros:**
- [client/src/lib/supabase.ts](../client/src/lib/supabase.ts) — deve criar cliente com `anonKey`, nunca `serviceRoleKey`
- [client/src/pages/Auth.tsx](../client/src/pages/Auth.tsx) — login/register com cliente anónimo
- [client/src/contexts/SessionContext.tsx](../client/src/contexts/SessionContext.tsx) — autenticação apenas com cliente anónimo

### Servidor (server/)
- [x] `server/supabase.ts` cria `supabaseAdmin` com `serviceRoleKey` (✅ OK)
- [x] `server/storage.ts` usa `supabaseAdmin` para uploads (✅ OK)
- [x] `server/_core/context.ts` valida JWT com `supabaseAuth` (✅ OK)
- [x] Nenhum cliente admin é exportado para o frontend

**Verificar ficheiros:**
- [server/supabase.ts](../server/supabase.ts) — clientes servidor (auth + admin)
- [server/storage.ts](../server/storage.ts) — upload privado
- [server/_core/context.ts](../server/_core/context.ts) — validação JWT

### Variáveis de Ambiente
- [x] `VITE_SUPABASE_URL` — exposta ao bundle ✅
- [x] `VITE_SUPABASE_ANON_KEY` — exposta ao bundle ✅
- [ ] `SUPABASE_SERVICE_ROLE_KEY` — **NUNCA no bundle** ⛔
- [ ] `DATABASE_URL` — **NUNCA no bundle** ⛔
- [ ] `.env.local` — **NUNCA commitir** ⛔

---

## 🚀 Build & Deploy

### Antes de build
```bash
# Compilar
pnpm check

# Verificar que não há erros
pnpm build

# Procurar por variáveis privadas no output
grep -r "sb_secret_" dist/ && echo "❌ ERRO!" || echo "✅ OK"
grep -r "SUPABASE_SERVICE_ROLE_KEY" dist/ && echo "❌ ERRO!" || echo "✅ OK"
grep -r "DATABASE_URL" dist/ && echo "❌ ERRO!" || echo "✅ OK"
```

### Em produção
- [ ] `.env.local` está definido no ambiente do servidor (não no ficheiro)
- [ ] `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são públicas (OK no environment)
- [ ] `SUPABASE_SERVICE_ROLE_KEY` e `DATABASE_URL` são privadas no servidor
- [ ] Bucket S3/Storage está configurado como público para imagens
- [ ] RLS está ativado em todas as tabelas (proteção de dados por linha)

---

## 🔍 Auditoria de Código

### Padrão Correto
```typescript
// ✅ CORRETO — Frontend com cliente anónimo
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true }
});
```

```typescript
// ✅ CORRETO — Servidor com admin + auth clients
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const supabaseAuth = createClient(url, anonKey);
export const supabaseAdmin = createClient(url, serviceRoleKey);
```

### Padrão Errado ❌
```typescript
// ❌ ERRADO — SERVICE_ROLE_KEY no frontend
import.meta.env.SUPABASE_SERVICE_ROLE_KEY  // Nunca!

// ❌ ERRADO — Database URL exposto
process.env.DATABASE_URL  // Nunca no frontend

// ❌ ERRADO — Chave em código
const serviceRoleKey = "sb_secret_REDACTED..."  // Nunca em código
```

---

## 📊 Status Atual

| Item | Status | Nota |
|---|---|---|
| `.env.local` preenchido | ✅ | Credenciais Supabase presentes |
| `VITE_SUPABASE_URL` | ✅ | Público, exposição segura |
| `VITE_SUPABASE_ANON_KEY` | ✅ | Público, limitado por RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Privado no servidor |
| `DATABASE_URL` | ✅ | Privado no servidor |
| Frontend sem SERVICE_ROLE_KEY | ✅ | Verificado |
| RLS ativado | ✅ | Migração SQL ativa |
| .gitignore com .env.local | ✅ | Seguro |

---

## ✨ Conclusão

Esta auditoria cobre apenas exposição de credenciais e presença de RLS. Não afirma que a aplicação está livre de vulnerabilidades.

- ✅ Chaves sensíveis não saem do servidor no bundle
- ✅ Frontend usa apenas cliente anónimo com RLS
- ✅ `.env.local` não é commitido
- ⚠️ Segredos locais em texto claro devem ser rotacionados e protegidos com `chmod 600`
- ⚠️ A aplicação da migration `0008_fix_admin_role_guard.sql` é obrigatória para a gestão de roles

Para o inventário completo de vulnerabilidades, sessões, login e painéis, veja [ANALISE_SEGURANCA_E_PAINES.md](ANALISE_SEGURANCA_E_PAINES.md). Para completar a configuração, passe ao [SETUP_SUPABASE.md](SETUP_SUPABASE.md).
