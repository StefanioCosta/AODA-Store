do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'profile_role'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.profile_role as enum ('client', 'admin');
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'order_status'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.order_status as enum ('pending', 'paid', 'cancelled', 'fulfilled');
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1
    from pg_type
    where typname = 'payment_method'
      and typnamespace = 'public'::regnamespace
  ) then
    create type public.payment_method as enum ('transfer', 'cod');
  end if;
end
$$;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name varchar(255) not null default 'Cliente AODA',
  email varchar(320) not null,
  role profile_role not null default 'client',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_email_unique
  on profiles(email);

create table if not exists inventory_products (
  id uuid primary key default gen_random_uuid(),
  external_id varchar(128) not null unique,
  name varchar(255) not null,
  category varchar(80) not null,
  image text,
  gallery_json text,
  tag varchar(120) not null default 'AODA',
  description text not null,
  colors_json text not null default '[]',
  sizes_json text not null default '[]',
  price integer not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inventory_products_stock_index
  on inventory_products(stock);

create table if not exists favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  product_id uuid not null references inventory_products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, product_id)
);

create index if not exists favorites_user_index
  on favorites(user_id);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  order_number varchar(64) not null unique,
  user_id uuid references profiles(id) on delete set null,
  status order_status not null default 'pending',
  payment_method payment_method not null,
  customer_name varchar(255) not null,
  customer_email varchar(320) not null,
  customer_phone varchar(64) not null,
  shipping_address text not null,
  province varchar(120) not null,
  municipality varchar(120) not null,
  subtotal integer not null check (subtotal >= 0),
  shipping_fee integer not null check (shipping_fee >= 0),
  total integer not null check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_created_index
  on orders(user_id, created_at);

create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  inventory_product_id uuid not null references inventory_products(id),
  product_name varchar(255) not null,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  selected_size varchar(40) not null,
  selected_color varchar(80) not null,
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_index
  on order_items(order_id);

create index if not exists order_items_product_index
  on order_items(inventory_product_id);


create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'::profile_role
  );
$$;


create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'Cliente AODA'),
    new.email
  )
  on conflict (id)
  do update set
    email = excluded.email,
    updated_at = now();

  return new;
end;
$$;


drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute procedure public.handle_new_user();


alter table profiles enable row level security;
alter table inventory_products enable row level security;
alter table favorites enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;


drop policy if exists profiles_self_select on profiles;

create policy profiles_self_select
on profiles
for select
using (
  id = auth.uid()
  or public.is_admin()
);


drop policy if exists profiles_self_update on profiles;

create policy profiles_self_update
on profiles
for update
using (
  id = auth.uid()
  or public.is_admin()
)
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


drop policy if exists products_public_read on inventory_products;

create policy products_public_read
on inventory_products
for select
using (
  active = true
  or public.is_admin()
);


drop policy if exists products_admin_write on inventory_products;

create policy products_admin_write
on inventory_products
for all
using (public.is_admin())
with check (public.is_admin());


drop policy if exists favorites_own on favorites;

create policy favorites_own
on favorites
for all
using (user_id = auth.uid())
with check (user_id = auth.uid());


drop policy if exists orders_own_read on orders;

create policy orders_own_read
on orders
for select
using (
  user_id = auth.uid()
  or public.is_admin()
);


drop policy if exists orders_own_insert on orders;


drop policy if exists orders_admin_update on orders;

create policy orders_admin_update
on orders
for update
using (public.is_admin())
with check (public.is_admin());


drop policy if exists order_items_own_read on order_items;

create policy order_items_own_read
on order_items
for select
using (
  exists (
    select 1
    from orders
    where orders.id = order_items.order_id
      and (
        orders.user_id = auth.uid()
        or public.is_admin()
      )
  )
);


insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id)
do update set public = true;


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
using (
  bucket_id = 'product-images'
  and public.is_admin()
)
with check (
  bucket_id = 'product-images'
  and public.is_admin()
);


drop policy if exists product_images_admin_delete on storage.objects;

create policy product_images_admin_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'product-images'
  and public.is_admin()
);