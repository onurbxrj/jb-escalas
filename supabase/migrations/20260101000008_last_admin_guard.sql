-- O sistema nunca fica sem administrador ativo: o último não pode ser rebaixado nem desativado.
create or replace function public.profiles_last_admin_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.active and not (new.role = 'admin' and new.active) then
    -- serializa: dois administradores não conseguem rebaixar um ao outro ao mesmo tempo
    perform pg_advisory_xact_lock(hashtext('profiles_last_admin'));
    if not exists (select 1 from public.profiles where id <> old.id and role = 'admin' and active) then
      raise exception 'Este é o último administrador ativo. Promova outra pessoa antes de alterar este perfil.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.profiles_last_admin_guard() from public, anon, authenticated;
create trigger profiles_last_admin_guard before update on public.profiles
  for each row execute function public.profiles_last_admin_guard();
