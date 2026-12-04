# AODA Store — Análise de segurança, sessões, login e painéis

> **Atualização 2026-12-03 — estado atual do código:** a arquitetura é autónoma. Não há Supabase SDK, Supabase Auth, MFA/2FA, comprovativos de pagamento nem dados bancários no checkout. A autenticação usa `profiles` + `scrypt` + JWT de 24 h num cookie `HttpOnly`/`SameSite=Lax`; os uploads são locais em `uploads/`; o checkout só suporta pagamento na entrega.
>
> O painel `/admin` tem **oito abas acessíveis**: Visão geral, Operações, Produtos, Categorias, Encomendas, Clientes, Auditoria e Definições. Operações e Auditoria foram ligadas à navegação e o botão “Auditoria” de Operações passou a funcionar. O checkbox de pagamento na entrega foi substituído por texto informativo, porque o método é obrigatório e não pode ser desativado. A integração WhatsApp mostra o estado no painel de Definições; sem `TWILIO_*`, os envios ficam `skipped`.
>
> O `.env.local` local foi limpo: sem `NODE_ENV=production`, sem CORS duplicado, sem analytics vazio e com bloco Twilio documentado. `.env.local` está `chmod 600`, não está versionado, e `uploads/` passou a estar no `.gitignore`.
>
> As secções abaixo são **histórico da auditoria de 2026-11-22** e referem-se à versão antiga com Supabase. Para o estado atual, usa o [`README.md`](../README.md).

Data: 2026-11-22. Escopo: `client/`, `server/`, `drizzle/`, `docs/` e configuração de deploy. Análise estática + testes automatizados; não foi feito teste de intrusão em produção.

## 1. Resumo executivo

**Sim, é possível resolver os problemas de sessão de admin e cliente.** A maioria não exige mudança de arquitetura: são falhas de configuração, de cache de role, de redirecionamento e de autorização. Nesta entrega foram corrigidos os itens marcados como **Corrigido**. Os itens **Ação no Supabase/infra** dependem de credenciais ou do painel do Supabase e estão detalhados no plano final.

O sistema tem uma base razoável (Zod, RLS, tRPC, `adminProcedure`, auth do Supabase, headers de segurança, validação de magic bytes), mas tinha quatro bloqueios reais:

1. O trigger `profiles_role_guard` impedia a promoção de qualquer administrador.
2. A tela de login enviava o e-mail de reset para `/login`, onde não existia formulário de nova palavra-passe.
3. O rate limiter confiava no `X-Forwarded-For` enviado pelo cliente.
4. A role do perfil ficava em cache por 5 minutos e caía para `client` em caso de erro.

## 2. Vulnerabilidades e correções

| ID | Sev. | Achado | Local | Estado |
| --- | --- | --- | --- | --- |
| S1 | Crítico | Trigger de RLS bloqueia promoção/demodição de admin: `is_admin()` usa `auth.uid()`, que é nulo fora de uma request PostgREST | `drizzle/0004_supabase_migration.sql:206`, `drizzle/supabase_production_setup.sql:177`, `server/db.ts:setProfileRole` | **Corrigido** em `drizzle/0008_fix_admin_role_guard.sql`; é preciso aplicar o SQL no Supabase |
| S2 | Alto | Upload de comprovativo autorizado por e-mail do perfil, que era editável pelo próprio usuário | `server/routers.ts:auth.updateProfile`, `server/orderRules.ts:29` | **Mitigado**: `updateProfile` ignora `email` e mantém o e-mail autenticado. Resta o risco residual de encomendas convidadas (ver P1) |
| S3 | Alto | Bypass do rate limit via `X-Forwarded-For` falso | `server/_core/rateLimit.ts:35` | **Corrigido**: passou a usar `req.ip` do Express (`TRUST_PROXY`) |
| S4 | Alto | Reset de palavra-passe sem formulário de nova senha; token de recovery ficava sem tratamento na URL | `client/src/pages/Auth.tsx` | **Corrigido**: modo de recuperação com `PASSWORD_RECOVERY`, validação de 8 caracteres e limpeza dos parâmetros sensíveis |
| S5 | Alto | `ADMIN_MFA_REQUIRED` parecia obrigatório, mas não exigia inscrição em MFA | `server/_core/trpc.ts:11` | **Corrigido**: modo `required` (exige fator + `aal2`), modo `true` (exige `aal2` quando há fator), modo `false` (desativado) |
| S6 | Médio | Token Supabase em `localStorage`; XSS roubaria sessão de admin | `client/src/lib/supabase.ts:6` | **Parcial**: PKCE ativado; migração completa para cookie HttpOnly/BFF está no plano P1 |
| S7 | Médio | Logout era no-op no servidor; token roubado continuava válido | `server/routers.ts:120` | **Corrigido**: `logout` chama `supabaseAdmin.auth.admin.signOut(token)` antes do `signOut()` local |
| S8 | Médio | Role em cache 5 min e fallback "client" em erro de `auth.me` | `client/src/contexts/SessionContext.tsx:19` | **Corrigido**: `staleTime: 0`, refetch ao focar, estados `roleReady`/`roleError` e botão de atualizar no estúdio |
| S9 | Médio | Sessão válida + perfil falho não redirecionava, deixando o usuário preso | `client/src/lib/authRedirect.ts:25` | **Corrigido**: redirecionamento em rotas protegidas com `?next=`; destinos externos rejeitados |
| S10 | Médio | CORS de produção apontava para localhost; `Allow-Credentials: true` sem CSRF | `.env.local:16`, `server/_core/index.ts:46` | **Corrigido no código**: header de credenciais removido; validação de origens http(s) em produção. **Ação**: definir `CORS_ALLOWED_ORIGINS` com o domínio real |
| S11 | Médio | Idempotência de pedidos partilhada entre clientes e sem limpeza | `server/db.ts:362` | **Corrigido**: chave escopada por usuário/e-mail + limpeza de entradas expiradas |
| S12 | Médio | Sem CSP; headers bons, mas faltava `frame-ancestors` | `server/_core/index.ts:47` | **Corrigido**: CSP em produção |
| S13 | Médio | Segredos reais em `.env.local` (modo 664) | `.env.local:2-9` | **Ação**: rotacionar `SUPABASE_SERVICE_ROLE_KEY` e a senha de `DATABASE_URL`, `chmod 600 .env.local`, usar secret manager no servidor |
| S14 | Médio | `store_settings` legível por anónimo via REST com dados bancários | `drizzle/0007_admin_operations.sql:103` | **Ação**: criar view pública só com colunas necessárias ao checkout e revogar `select` direto na tabela |
| S15 | Médio | `orders.create` público reserva stock sem expiração | `server/routers.ts:413`, `server/db.ts:364` | **Ação**: expirar reservas `pending` e repor stock; exigir login/token/captcha |
| Médio | Wildcards `%` e `_` em pesquisas admin | `server/db.ts:486,646` | **Corrigido**: escape de `LIKE` |
| Baixo | Dois entrypoints de servidor; `server/index.ts` não regista tRPC nem headers | `server/index.ts:1` | **Ação**: apagar o arquivo ou reexportar o entrypoint real; usar sempre `pnpm start` |
| Baixo | Helper de cookie não usado com `SameSite=None` e 1 ano | `server/_core/cookies.ts` | **Corrigido**: `SameSite=Lax`, 24 h; recomenda-se remover o arquivo se não for usado |
| Baixo | Favoritos locais podiam ser sobrescritos no login | `client/src/contexts/StoreContext.tsx` | **Corrigido**: união local/remoto uma vez por usuário e persistência só após carregamento remoto |
| Baixo | Painel de definições ficava preso em "A carregar…" em erro de query | `client/src/pages/admin/StoreSettingsPanel.tsx:98` | **Corrigido**: estado de erro com "Tentar novamente" |

Não foi encontrado XSS por interpolação de dados do usuário (o único `dangerouslySetInnerHTML` usa config estática em `chart.tsx`). CSRF clássico não é explorável hoje porque a autenticação é Bearer, não cookie.

## 3. Sessões: admin e cliente

### Sessão admin

- **Causa raiz da falha de acesso:** a role vinha de `public.profiles`, mas o trigger de RLS impedia alterações de `role` fora de uma chamada autenticada com `auth.uid()`. Como o backend usa `DATABASE_URL` direto, a promoção falhava. Corrigido pela migration 0008.
- **Role stale:** o `useAuth` deriva de `SessionContext`; agora `auth.me` é refetchado ao focar e pode ser invalidado pelo botão no cabeçalho ou após `customers.setRole`.
- **MFA:** `Admin.tsx` agora espera `roleReady` e o carregamento do AAL antes de decidir entre challenge e workspace; em erro de perfil mostra uma tela de retry em vez de "perfil cliente".
- ainda depende de configuração: aplicar migration 0008, relogin após promover, e escolher `ADMIN_MFA_REQUIRED` (`required` para política rígida).

### Sessão cliente

- Redirecionamento preserva `?next=` de forma segura (somente caminhos internos).
- Favoritos locais não são mais apagados antes da sincronização remota.
- Logout revoga tokens no servidor.
- **Risco restante:** encomendas feitas como convidado não são vinculadas à conta após cadastro (`server/db.ts:460`), e upload de comprovativo convidado ainda usa e-mail como credencial de posse (S2 residual).

## 4. Tela de login — verificação

Antes: login/registo/reset diretos ao Supabase; reset quebrado; sem `returnTo`; cadastro assumia sucesso mesmo com confirmação de e-mail; senha mínima 6; erros crus exibidos; `detectSessionInUrl` sem PKCE.

Depois (`client/src/pages/Auth.tsx`, `client/src/lib/supabase.ts`):

- fluxo PKCE;
- modo de recuperação (`PASSWORD_RECOVERY`) com nova senha mínima de 8 caracteres e limpeza de parâmetros sensíveis da URL;
- `?next=` validado e preservado;
- cadastro detecta `data.session === null` e informa confirmação de e-mail;
- mensagens de erro mapeadas (credenciais inválidas, e-mail não confirmado, rate limit), evitando enumeração de contas;
- `autoComplete` adequado, `aria-selected` nas abas e estados de carregamento.

## 5. Painéis existentes

| Painel / rota | Função | Estado e pontos de atenção |
| --- | --- | --- |
| `/` Home | Hero, manifesto, categorias, peças em destaque, newsletter, links sociais | Funcional. O formulário de newsletter não envia nada (`preventDefault` vazio) — é decorativo. Canonical/og usam domínio fixo `aoda-store.com`. |
| `/story` | História da marca (definida inline em `App.tsx:23`) | Estático; sem `SiteHeader`, navegação depende do rodapé da home. |
| `/shop` | Catálogo com filtro por categoria, pesquisa, "só favoritos" e modal de produto | Funcional; filtros e `?category=`/`?focus=` convivem (pode haver divergência entre query string e estado local). Sem paginação. |
| `/casacos`, `/objetos` | Atalhos de categoria | Reutilizam `CategoryPage`; duplicação de rotas com caixa alta/baixa. |
| `/cart` | Linhas do carrinho, quantidade, remoção e resumo | **Inconsistência corrigida parcialmente:** portes fixos em 1.800 Kz (`Cart.tsx:9`), enquanto o checkout usa `settings.public`. Recomenda-se usar os settings também no carrinho. |
| `/checkout` | Dados de entrega, método de pagamento, criação de encomenda transacional e upload do comprovativo | Mais completo; fallback de dados bancários embutido no servidor. Pedido pendente não expira (S15). |
| `/account` | Encomendas do cliente, upload de comprovativo, edição de nome e logout | Com sessão: dados remotos; sem sessão: favoritos locais. Encomendas de convidado não aparecem. O upload usa e-mail do perfil (S2 mitigado). |
| `/favorites` | Arquivo pessoal de peças guardadas | Funcional; botão de imagem não navega para o produto (`Favorites.tsx:38`). |
| `/contact` | Contacto/informações | Estático; sem validação de formulário (não há envio). |
| `/login` | Entrar, criar conta e recuperar senha | Verificado e reforçado na seção 4. |
| `/admin` — Visão geral | Métricas de vendas, stock, categorias, ações rápidas e peças recentes | Funcional; estados de erro por query. Agora navegável por `?tab=`. |
| `/admin` — Produtos | CRUD de peças, stock, ativação e upload de imagem | Funcional; auditado. Validação de imagem no servidor por magic bytes. |
| `/admin` — Categorias | CRUD de categorias | Funcional; `active` controla publicação. |
| `/admin` — Encomendas | Lista, pesquisa, filtro por estado, detalhe, mudança de estado e comprovativo | Funcional; transições de estado validadas em `orderRules.ts`. |
| `/admin` — Operações | Receita mensal, ticket médio, mais vendidos | Funcional; gráfico CSS puro, sem dependência de chart library. |
| `/admin` — Clientes | Pesquisa, paginação e promoção/demodição | Agora depende da migration 0008 para funcionar; invalidate `auth.me` já existia. |
| `/admin` — Auditoria | Log paginado de ações administrativas | Funcional; exibe metadados em `<pre>`. |
| `/admin` — Definições | Regras comerciais, dados bancários, notificações e 2FA | Bug de "A carregar…" em erro corrigido; erros de `listFactors` agora visíveis. |
| `ComponentShowcase` | Catálogo de componentes UI (não roteado) | Ferramenta de desenvolvimento; não é painel de produção. |
| `NotFound` | 404 com botão de retorno | Funcional; `SeoMeta` genérico seria recomendável. |

Melhorias aplicadas ao estúdio: abas profundas via URL, `aria-current` e `<nav>` rotulado, link "voltar à loja", badge de 2FA, e-mail do administrador no rodapé lateral, botão de recarregar permissões e telas de erro de role com retry.

## 6. Plano de ação priorizado

### P0 — antes de publicar
1. Aplicar `drizzle/0008_fix_admin_role_guard.sql` no Supabase e testar promoção + demodição.
2. Rotacionar `SUPABASE_SERVICE_ROLE_KEY` e a senha de `DATABASE_URL`; `chmod 600 .env.local`; mover segredos para o provedor de hosting.
3. Definir `CORS_ALLOWED_ORIGINS` com a origem exata do domínio e `TRUST_PROXY` coerente com o proxy.
4. `pnpm check && pnpm test && pnpm build`; confirmar no log `[Server Init]` apenas os booleanos esperados.
5. Confirmar que `ADMIN_MFA_REQUIRED` reflete a política desejada (`required` recomenda-se após inscrever todos os admins).

### P1 — curto prazo
- Token de prova por encomenda convidada (substituir autorização por e-mail) e bloqueio de reupload sem aprovação admin.
- Expiração de reservas `pending` com reposição de stock; limites de criação de pedido por IP/conta.
- Cookie de sessão HttpOnly via BFF, ou no mínimo reduzir TTL e manter denylist por `jti`.
- View `public_store_settings` com colunas mínimas para checkout.
- Vincular encomendas de convidado à conta após verificação de e-mail.
- Carrinho usando `settings.public` para portes; newsletter e contacto com action real ou estados claros.

### P2 — hardening
- Renovar `docs/SECURITY_AUDIT.md` (hoje afirma "o projeto está seguro" sem cobrir estes achados).
- Testes de integração: promoção/demodição, `aal1` vs `aal2`, upload por e-mail, spoof de XFF, reset de senha e CORS.
- Remover `server/index.ts` duplicado e o helper de cookies não usado.
- Monitorização e alertas para `[Context DB Error]`, `[Logout]`, 429 e falhas de notificação.
