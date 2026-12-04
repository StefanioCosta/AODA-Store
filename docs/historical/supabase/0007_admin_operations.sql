-- 0007_admin_operations.sql
-- Operações do estúdio: histórico de estados, auditoria persistente,
-- notificações ao cliente e definições configuráveis da loja.
--
-- CONDIÇÃO: aplicar depois das migrations 0004–0006. Idempotente.

create table if not exists "order_status_history" (
  "id" uuid primary key default gen_random_uuid(),
  "order_id" uuid not null references "orders" ("id") on delete cascade,
  "from_status" public.order_status,
  "to_status" public.order_status not null,
  "changed_by_id" uuid references "profiles" ("id") on delete set null,
  "changed_by_name" varchar(255),
  "note" text,
  "created_at" timestamptz not null default now()
);

create index if not exists "order_status_history_order_index"
  on "order_status_history" ("order_id", "created_at");

create table if not exists "admin_audit_logs" (
  "id" uuid primary key default gen_random_uuid(),
  "actor_id" uuid references "profiles" ("id") on delete set null,
  "actor_name" varchar(255),
  "actor_email" varchar(320),
  "action" varchar(120) not null,
  "entity_type" varchar(80) not null,
  "entity_id" varchar(255),
  "metadata" text,
  "created_at" timestamptz not null default now()
);

create index if not exists "admin_audit_logs_created_index"
  on "admin_audit_logs" ("created_at");

create index if not exists "admin_audit_logs_entity_index"
  on "admin_audit_logs" ("entity_type", "entity_id");

create table if not exists "customer_notifications" (
  "id" uuid primary key default gen_random_uuid(),
  "order_id" uuid references "orders" ("id") on delete cascade,
  "channel" varchar(40) not null default 'whatsapp',
  "recipient" varchar(320) not null,
  "template_key" varchar(120),
  "status" varchar(40) not null,
  "message" text not null,
  "error" text,
  "created_by_id" uuid references "profiles" ("id") on delete set null,
  "created_at" timestamptz not null default now()
);

create index if not exists "customer_notifications_order_index"
  on "customer_notifications" ("order_id", "created_at");

create table if not exists "store_settings" (
  "id" integer primary key default 1,
  "shipping_fee" integer not null default 1800 check ("shipping_fee" >= 0),
  "free_shipping_threshold" integer not null default 0 check ("free_shipping_threshold" >= 0),
  "default_low_stock_threshold" integer not null default 5 check ("default_low_stock_threshold" >= 0),
  "max_item_quantity" integer not null default 20 check ("max_item_quantity" > 0),
  "max_items_per_order" integer not null default 30 check ("max_items_per_order" > 0),
  "bank_name" varchar(160) not null default 'Banco Atlântico',
  "bank_account_holder" varchar(255) not null default 'Stefanio Elisandro Suluka Costa',
  "bank_account_number" varchar(120) not null default '',
  "bank_iban" varchar(120) not null default 'AO06005500005258779510183',
  "bank_instructions" text not null default 'Usa o número da encomenda como referência.',
  "support_email" varchar(320) not null default '',
  "support_phone" varchar(64) not null default '',
  "transfer_enabled" boolean not null default true,
  "cod_enabled" boolean not null default true,
  "customer_notifications_enabled" boolean not null default true,
  "order_status_template" text not null default 'Olá {customerName}, a tua encomenda {orderNumber} passou para {status}. Obrigado pela confiança na AODA.',
  "updated_at" timestamptz not null default now(),
  "updated_by_id" uuid references "profiles" ("id") on delete set null
);

insert into "store_settings" ("id") values (1)
on conflict ("id") do nothing;

alter table "order_status_history" enable row level security;
alter table "admin_audit_logs" enable row level security;
alter table "customer_notifications" enable row level security;
alter table "store_settings" enable row level security;

drop policy if exists "order_status_history_admin_read" on "order_status_history";
create policy "order_status_history_admin_read"
on "order_status_history"
for select
using (public.is_admin());

drop policy if exists "admin_audit_logs_admin_read" on "admin_audit_logs";
create policy "admin_audit_logs_admin_read"
on "admin_audit_logs"
for select
using (public.is_admin());

drop policy if exists "customer_notifications_admin_read" on "customer_notifications";
create policy "customer_notifications_admin_read"
on "customer_notifications"
for select
using (public.is_admin());

drop policy if exists "store_settings_public_read" on "store_settings";
create policy "store_settings_public_read"
on "store_settings"
for select
using (true);

drop policy if exists "store_settings_admin_write" on "store_settings";
create policy "store_settings_admin_write"
on "store_settings"
for all
using (public.is_admin())
with check (public.is_admin());
