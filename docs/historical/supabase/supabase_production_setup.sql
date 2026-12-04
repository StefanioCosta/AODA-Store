-- =============================================================================
-- AODA-Store · Configuração de produção — Supabase SQL Editor
-- -----------------------------------------------------------------------------
-- PRÉ-REQUISITOS:
--   1. Já deves ter aplicado as migrations Drizzle (0000 → 0007) na base de
--      dados. Se não, aplica primeiro: 0000…0004 e as migrations SQL manuais
--      0005 (gestão de encomendas), 0006 (categorias) e 0007 (operações) — ver docs.
--   2. Este ficheiro é IDEMPOTENTE (pode correr mais do que uma vez).
--   3. Deve correr no painel Supabase → SQL Editor (utilizador com role
--      `postgres`/owner, não revogado). O server acede com SERVICE_ROLE (que
--      ignora RLS) e a coluna `storage.foldername` existe apenas em Supabase,
--      por isso NÃO correr este ficheiro numa BD PostgreSQL "normal".
--
-- SECÇÃO: 1) Buckets 2) Políticas do bucket product-images  3) payment-proofs
--         4) Hardening RLS 5) Promover conta a admin (EDITAR antes de correr)
-- =============================================================================


-- =============================================================================
-- 1. BUCKETS DE STORAGE
-- =============================================================================

-- product-images → público (imagens do catálogo, servidas por CDN)
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

-- payment-proofs → PRIVADO (comprovativos de transferência)
-- Só o servidor (service role) escreve; leitura via signed URL gerada pelo
-- servidor OU pelo RLS abaixo (dono da encomenda / admin).
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do update set public = false;


-- =============================================================================
-- 2. POLÍTICAS STORAGE · product-images (leitura pública, escrita só admin)
-- =============================================================================

drop policy if exists product_images_public_read on storage.objects;
create policy product_images_public_read
on storage.objects
for select
using (
  bucket_id = 'product-images'
);

drop policy if exists product_images_admin_insert on storage.objects;
create policy product_images_admin_insert
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'product-images'
  and public.is_admin()
  and (storage.foldername(name))[1] = 'products'
);

drop policy if exists product_images_admin_update on storage.objects;
create policy product_images_admin_update
on storage.objects
for update
to authenticated
using (bucket_id = 'product-images' and public.is_admin())
with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists product_images_admin_delete on storage.objects;
create policy product_images_admin_delete
on storage.objects
for delete
to authenticated
using (bucket_id = 'product-images' and public.is_admin());


-- =============================================================================
-- 3. POLÍTICAS STORAGE · payment-proofs (privado: dono da encomenda ou admin)
-- =============================================================================

-- Função auxiliar: devolve o id da encomenda a que pertence um objeto.
-- Convenção de caminho (escrita pelo servidor):  orders/<orderId>/<segredo>
create or replace function public.payment_proof_order_id(name text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select o.id
  from public.orders o
  where (storage.foldername(name))[1] = 'orders'
    and o.id::text = (storage.foldername(name))[2]
$$;

-- Leitura: só o dono da encomenda ou um admin.
-- O servidor usa SERVICE_ROLE (ignora RLS) para gerar signed URLs curtas.
drop policy if exists payment_proofs_read on storage.objects;
create policy payment_proofs_read
on storage.objects
for select
using (
  bucket_id = 'payment-proofs'
  and exists (
    select 1
    from public.orders o
    where o.id::text = (storage.foldername(name))[2]
      and (o.user_id = auth.uid() or public.is_admin())
  )
);

-- Escrita/update/delete: SEM política para anon/authenticated → só o
-- SERVICE_ROLE do servidor consegue (ignora RLS).
drop policy if exists payment_proofs_insert on storage.objects;
drop policy if exists payment_proofs_update on storage.objects;
drop policy if exists payment_proofs_delete on storage.objects;


-- =============================================================================
-- 4. HARDENING RLS (tabelas) — escrita sensível apenas via serviço (service role)
--    Leitura: cliente vê só o seu; admin vê tudo.
-- =============================================================================

-- 4.1 ORDERS
-- O cliente NUNCA cria/edita encomendas diretamente na BD: tudo passa pelo
-- servidor tRPC (service role). Remove o insert permissivo da migration base.
drop policy if exists orders_own_insert on orders;
drop policy if exists order_items_own_insert on order_items;

-- Leitura: apenas o dono ou admin.
drop policy if exists orders_own_read on orders;
create policy orders_own_read
on orders
for select
using (user_id = auth.uid() or public.is_admin());

-- Updates de estado: apenas admin (o servidor com service role ignora isto).
drop policy if exists orders_admin_update on orders;
create policy orders_admin_update
on orders
for update
using (public.is_admin())
with check (public.is_admin());

-- 4.2 ORDER_ITEMS
-- O cliente não escreve order_items diretamente (sem política → só service role).

drop policy if exists order_items_own_read on order_items;
create policy order_items_own_read
on order_items
for select
using (
  exists (
    select 1 from orders
    where orders.id = order_items.order_id
      and (orders.user_id = auth.uid() or public.is_admin())
  )
);

-- 4.3 PROFILES
-- O utilizador pode ler/atualizar o próprio perfil, mas NUNCA mudar a própria
-- role (evita escalada de privilégios cliente → admin via API direta).
drop policy if exists profiles_self_select on profiles;
create policy profiles_self_select
on profiles
for select
using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_self_update on profiles;
create policy profiles_self_update
on profiles
for update
using (id = auth.uid() or public.is_admin())
with check (
  public.is_admin()
  or (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()))
);

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role is distinct from new.role and not public.is_admin() then
    raise exception 'A role do perfil não pode ser alterada diretamente.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_role_guard on profiles;
create trigger profiles_role_guard
before update on profiles
for each row
when (old.role is distinct from new.role)
execute procedure public.prevent_profile_role_change();

-- 4.4 INVENTORY_PRODUCTS
-- Leitura pública apenas de peças ativas; escrita/delete apenas admin.
drop policy if exists products_public_read on inventory_products;
create policy products_public_read
on inventory_products
for select
using (active = true or public.is_admin());

drop policy if exists products_admin_write on inventory_products;
create policy products_admin_write
on inventory_products
for all
using (public.is_admin())
with check (public.is_admin());

-- 4.5 FAVORITES — sempre do próprio utilizador.
drop policy if exists favorites_own on favorites;
create policy favorites_own
on favorites
for all
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- 4.6 CATEGORIES — leitura pública das categorias ativas; escrita apenas admin.
alter table categories enable row level security;

drop policy if exists categories_public_read on categories;
create policy categories_public_read
on categories
for select
using (active = true or public.is_admin());

drop policy if exists categories_admin_write on categories;
create policy categories_admin_write
on categories
for all
using (public.is_admin())
with check (public.is_admin());


-- =============================================================================
-- 5. PROMOVER CONTA A ADMIN  (EDITAR antes de correr!)
-- =============================================================================

-- Opção A — por e-mail:
-- update public.profiles
-- set role = 'admin'
-- where email = 'SEU_EMAIL@exemplo.com';

-- Opção B — por UUID (mais segura): tirar o id em Supabase → Auth → Users
-- update public.profiles
-- set role = 'admin'
-- where id = '00000000-0000-0000-0000-000000000000';

-- Verificar:
-- select id, email, role from public.profiles order by created_at;