# AODA Store — Checklist manual de produção

> **Documento histórico (2026-11-22).** Refere-se à arquitetura antiga com Supabase Auth/Storage/MFA, comprovativos e dados bancários, que já não existem no código. Para o estado atual usa o [`README.md`](README.md).

Este documento reúne os passos manuais que tens de fazer fora do código para colocar a AODA Store em produção com segurança.

> Importante: o código já está preparado para receber as configurações reais. O que falta é a parte externa do ambiente: Supabase, domínio, proxy, SSL e Twilio.

---

## 1) Prepara o ambiente local de produção

### 1.1 Copia o exemplo de env

No projeto raiz:

```bash
cp .env.local.example .env.local
```

Preenche os valores reais no `.env.local`.

### 1.2 Variáveis obrigatórias

Configura estas variáveis no `.env.local`:

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
CORS_ALLOWED_ORIGINS=https://www.seu-dominio.com
DATABASE_URL=postgresql://postgres:...@db....supabase.co:5432/postgres
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-anon
SUPABASE_URL=https://seu-projeto.supabase.co
SUPABASE_ANON_KEY=sua-chave-anon
SUPABASE_SERVICE_ROLE_KEY=sua-chave-service-role
SUPABASE_STORAGE_BUCKET=product-images
VITE_WHATSAPP_NUMBER=244900000000
VITE_BANK_NAME=Banco Atlântico
VITE_BANK_ACCOUNT_HOLDER=Stefanio Elisandro Suluka Costa
VITE_BANK_IBAN=AO06005500005258779510183
```

### 1.3 Variáveis opcionais mas importantes

Se quiseres notificações por WhatsApp:

```env
TWILIO_ACCOUNT_SID=ACxxxxxxxx
TWILIO_AUTH_TOKEN=seu-token
TWILIO_WHATSAPP_FROM=+14155555555
OWNER_WHATSAPP_TO=+244900000000
TWILIO_CONTENT_SID_NEW_ORDER=HXxxx
TWILIO_CONTENT_SID_LOW_STOCK=HXxxx
TWILIO_CONTENT_SID_PROOF=HXxxx
```

> Se não preencheres estas, a app continua a funcionar e as notificações ficam só em log.

---

## 2) Configuração do Supabase

Vai ao painel do Supabase e faz o seguinte.

### 2.1 Cria o projeto e liga a base de dados

1. Cria o projeto Supabase.
2. Vai a "Project settings" > "Database".
3. Copia a URL da base de dados e guarda em `DATABASE_URL`.
4. Copia também as chaves:
   - `anon key`
   - `service role key`
5. Confirma se o projeto tem Auth e Storage ativos.

### 2.2 Corre as SQLs no SQL Editor

No SQL Editor do Supabase, corre nesta ordem:

1. `drizzle/0004_supabase_migration.sql`
2. `drizzle/0005_orders_management.sql`
3. `drizzle/supabase_production_setup.sql`

> A ordem importa. O schema inicial deve entrar primeiro, depois os estados das encomendas e, por fim, a configuração de produção/storage.

### 2.3 Confirmar buckets e policies

Depois de correr o setup de produção, confirma:

- bucket `product-images` existe e é público
- bucket `payment-proofs` existe e é privado
- as policies de leitura/gravação estão corretas
- o acesso do cliente só é permitido ao próprio comprovativo e ao perfil do próprio

### 2.4 Promover o primeiro administrador

No fim de `drizzle/supabase_production_setup.sql` existe um bloco comentado para promover o primeiro admin. Faz isto:

1. Abre o ficheiro.
2. Encontra o bloco comentado com o e-mail de exemplo.
3. Substitui `aer-anonymous-email@exemplo.com` pelo teu e-mail real.
4. Recorre o SQL.
5. Verifica a query final do ficheiro para confirmar que ele foi promovido.

---

## 3) Configuração do Twilio / WhatsApp

### 3.1 Cria o número WhatsApp no Twilio

1. Entra no Twilio Console.
2. Cria um número do tipo WhatsApp.
3. Liga o número ao Twilio Sandbox ou usa um número aprovado para produção.
4. Guarda:
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_WHATSAPP_FROM`
   - `OWNER_WHATSAPP_TO`

### 3.2 Configura os templates aprovados

Se quiseres usar `ContentSid`, então no Twilio Templates:

- cria template para nova encomenda
- cria template para stock baixo
- cria template para comprovativo recebido

Depois guarda os IDs nos envs:

```env
TWILIO_CONTENT_SID_NEW_ORDER=
TWILIO_CONTENT_SID_LOW_STOCK=
TWILIO_CONTENT_SID_PROOF=
```

> Se não tiveres templates aprovados, o servidor usa texto livre e continua a funcionar.

---

## 4) Configuração do domínio e proxy

### 4.1 Domínio

1. Compra ou aponta um domínio para a tua app.
2. Configura DNS com um record A ou CNAME para o servidor da app.
3. Ativa HTTPS.

### 4.2 Reverse proxy

Coloca o Node a correr na porta 3000 e usa Nginx ou Caddy na frente.

Exemplo de configuração Nginx:

```nginx
server {
    listen 80;
    server_name www.seu-dominio.com seu-dominio.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name www.seu-dominio.com seu-dominio.com;

    ssl_certificate /etc/letsencrypt/live/seu-dominio.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/seu-dominio.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

> Em produção, o `TRUST_PROXY=1` deve coincidir com a presença do reverse proxy.

---

## 5) Faz o build e arranca a app em produção

No servidor:

```bash
cd /home/erenkruger/Dark/AODA-Store
pnpm install
pnpm check
pnpm test
pnpm build
NODE_ENV=production node dist/index.js
```

Se tudo estiver bem, a app deve servir:

- frontend estático em `/dist/public`
- API tRPC em `/api/trpc`

---

## 6) Validação final do fluxo

Faz um teste real do funcionamento da loja:

### 6.1 Teste de login e autenticação

1. Cria uma conta no frontend.
2. Confirma que o login funciona.
3. Verifica que o perfil aparece corretamente.

### 6.2 Teste de checkout

1. Adiciona um artigo ao carrinho.
2. Cria a encomenda.
3. Confirma que o pedido aparece com estado correto.
4. Verifica que não há duplicação por reenvio.

### 6.3 Teste de comprovativo

1. Como cliente, anexa o comprovativo bancário.
2. Verifica se o ficheiro é validado corretamente.
3. Como admin, confirma que o comprovativo pode ser visto.

### 6.4 Teste de notificação

1. Cria uma nova encomenda.
2. Verifica se o WhatsApp recebido no dono usa a notificação correta.
3. Se não houver template válido, verifica se o fallback em texto livre está a funcionar.

---

## 7) Checklist final antes de abrir ao público

- [ ] `.env.local` com valores reais
- [ ] `DATABASE_URL` preenchida
- [ ] Supabase project configurado
- [ ] SQLs aplicados na ordem correta
- [ ] bucket `product-images` e `payment-proofs` ativos
- [ ] admin promovido
- [ ] domínio HTTPS ativo
- [ ] reverse proxy configurado
- [ ] `TRUST_PROXY` correto
- [ ] `CORS_ALLOWED_ORIGINS` com o domínio real
- [ ] Twilio configurado e testado
- [ ] testes passaram
- [ ] build de produção passou
- [ ] fluxo de encomenda e comprovativo validado

---

## 8) Dicas de segurança

- Nunca commits `.env.local`
- Nunca expões `SUPABASE_SERVICE_ROLE_KEY` no frontend
- Mantém `payment-proofs` privado
- Usa HTTPS em produção
- Mantém o `CORS_ALLOWED_ORIGINS` estrito ao domínio real
- Mantém `X-Frame-Options`, `Referrer-Policy` e `Permissions-Policy` ativos

---

## 9) Estado final recomendado

Quando este checklist estiver totalmente concluído, o projeto estará pronto para produção em termos de configuração externa e deployment real.

Se fores seguir tudo pela ordem, faz este plano:

1. `.env.local`
2. Supabase SQL
3. admin promotion
4. Twilio WhatsApp
5. domínio + proxy + HTTPS
6. build e arranque
7. smoke tests
8. abrir ao público

---

Se quiseres, posso também criar uma versão mais curta em formato de "checklist de 10 minutos" para impressão ou para colares no documento de deploy do projeto.
