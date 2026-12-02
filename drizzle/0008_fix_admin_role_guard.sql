create or replace function public.can_manage_profile_roles()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    current_setting('request.jwt.claims', true) is null
    or coalesce(current_setting('request.jwt.claims', true), '') = ''
    or nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' = 'service_role'
    or public.is_admin();
$$;

create or replace function public.prevent_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.role is distinct from new.role and not public.can_manage_profile_roles() then
    raise exception 'A role do perfil não pode ser alterada diretamente.';
  end if;
  return new;
end;
$$;

drop policy if exists profiles_self_update on profiles;
create policy profiles_self_update
on profiles
for update
using (id = auth.uid() or public.is_admin())
with check (
  public.can_manage_profile_roles()
  or (id = auth.uid() and role = (select role from public.profiles where id = auth.uid()))
);

drop trigger if exists profiles_role_guard on profiles;
create trigger profiles_role_guard
before update on profiles
for each row
when (old.role is distinct from new.role)
execute procedure public.prevent_profile_role_change();
