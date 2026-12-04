-- AODA Store — promoções reais de administrador no Supabase
-- Executa no painel Supabase → SQL Editor, com ligação ao projeto correto.

-- 1) Verificar o utilizador autenticado
select id, email, created_at
from auth.users
where email = 'SEU_EMAIL@EXEMPLO.COM';

-- 2) Verificar se existe o perfil em public.profiles
select id, email, role, name, created_at
from public.profiles
where email = 'SEU_EMAIL@EXEMPLO.COM';

-- 3) Se a linha do perfil existir, promover o perfil para admin
update public.profiles
set role = 'admin', updated_at = now()
where email = 'SEU_EMAIL@EXEMPLO.COM';

-- 4) Se a linha não existir, criar primeiro o perfil e depois promover
insert into public.profiles (id, name, email, role)
values (
  '00000000-0000-0000-0000-000000000000',
  'Administrador AODA',
  'SEU_EMAIL@EXEMPLO.COM',
  'admin'
)
on conflict (id) do update
set email = excluded.email,
    name = excluded.name,
    role = 'admin',
    updated_at = now();

-- 5) Confirmar a atribuição final
select id, email, role from public.profiles order by created_at;

-- Observações:
-- - O projeto usa a enum profile_role com valores: 'client' e 'admin'.
-- - O admin real não é “hardcoded” no front-end; a decisão está na base de dados.
-- - Depois de fazer a promoção, o utilizador precisa de iniciar sessão outra vez para o back-end carregar a nova role.
