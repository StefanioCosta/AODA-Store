-- 0006_categories.sql
-- Categorias persistidas no Supabase, migradas a partir das cinco categorias
-- existentes da AODA. Não remove nem recria produtos: apenas adiciona a
-- referência category_id e liga cada produto pelo nome atual da categoria.
--
-- CONDIÇÃO: aplicar depois da 0004 (e 0005). Idempotente.

create table if not exists "categories" (
  "id" uuid primary key default gen_random_uuid(),
  "name" varchar(80) not null,
  "slug" varchar(100) not null,
  "description" text not null default '',
  "image" text,
  "active" boolean not null default true,
  "created_at" timestamptz not null default now(),
  "updated_at" timestamptz not null default now()
);

create unique index if not exists "categories_name_unique"
  on "categories" ("name");

create unique index if not exists "categories_slug_unique"
  on "categories" ("slug");

insert into "categories" ("name", "slug", "description", "image", "active")
values
  ('T-shirts', 't-shirts', 'Algodão, gesto e presença.', '/assets/hero_nature_73790e3c.jpg', true),
  ('Casacos', 'casacos', 'Silhuetas que ocupam espaço.', '/assets/aoda-cape-editorial_d68e7b41.jpg', true),
  ('Acessórios', 'acessorios', 'Detalhes que contam antes de falar.', '/assets/Sacolas-product-4-3.jpg', true),
  ('Objetos', 'objetos', 'Peças para viver a marca fora do espelho.', '/assets/objects-aoda-dark.jpg', true),
  ('Edições', 'edicoes', 'Pequenas séries. Grande presença.', '/assets/casacos-product-9.jpg', true)
on conflict ("name") do nothing;

alter table "inventory_products"
  add column if not exists "category_id" uuid references "categories" ("id") on delete set null;

create index if not exists "inventory_products_category_id_index"
  on "inventory_products" ("category_id");

-- Liga cada produto existente à categoria pelo nome atual, sem alterar qualquer
-- outro campo do produto. Só preenche referências ainda vazias.
update "inventory_products" as product
set "category_id" = category."id"
from "categories" as category
where product."category_id" is null
  and lower(product."category") = lower(category."name");

-- RLS: leitura pública apenas de categorias ativas; escrita apenas admins.
alter table "categories" enable row level security;

drop policy if exists "categories_public_read" on "categories";
create policy "categories_public_read"
on "categories"
for select
using (
  "active" = true
  or public.is_admin()
);

drop policy if exists "categories_admin_write" on "categories";
create policy "categories_admin_write"
on "categories"
for all
using (public.is_admin())
with check (public.is_admin());

-- Verificação pós-migração (informativa, não bloqueia a migration):
--   select count(*) as produtos_sem_categoria
--   from inventory_products
--   where category_id is null;
