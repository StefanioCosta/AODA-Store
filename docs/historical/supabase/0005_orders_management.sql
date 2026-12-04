-- 0005_orders_management.sql
-- Gestão de encomendas: novo workflow de estados, comprovativo de pagamento
-- e chave de idempotência.
--
-- CONDIÇÃO: aplicar após a migration 0004 (e NÃO as 0000–0003, que são legado
-- MySQL incompatível). É idempotente para as colunas; a reconstrução do enum é
-- segura para repetir em uma BD já atualizada.

alter table "orders" add column if not exists "payment_proof_path" text;
alter table "orders" add column if not exists "idempotency_key" varchar(128);

create unique index if not exists "orders_idempotency_key_unique"
  on "orders" ("idempotency_key");

-- Reconstroi o enum para o workflow da AODA sem perder dados existentes.
do $$
begin
  if exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'order_status'
  ) then
    if exists (
      select 1
      from unnest(enum_range(null::public.order_status)) as value
      where value in ('paid', 'fulfilled')
    ) then
      create type public.order_status_new as enum ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled');

      alter table "orders" add column if not exists "status_new" public.order_status_new;
      update "orders"
      set "status_new" = case
        when "status" = 'paid' then 'confirmed'::public.order_status_new
        when "status" = 'fulfilled' then 'delivered'::public.order_status_new
        when "status" = 'cancelled' then 'cancelled'::public.order_status_new
        when "status" = 'pending' then 'pending'::public.order_status_new
        else 'pending'::public.order_status_new
      end;

      alter table "orders" drop column if exists "status";
      alter table "orders" rename column "status_new" to "status";
      alter table "orders" alter column "status" set default 'pending'::public.order_status_new;
      alter table "orders" alter column "status" set not null;

      alter type public.order_status rename to order_status_old;
      alter type public.order_status_new rename to order_status;
      drop type if exists public.order_status_old;
    end if;
  else
    create type if not exists public.order_status as enum ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled');
  end if;
end $$;