-- Cada pessoa altera o próprio nome. Perfil (admin/gestor) e situação continuam só com administradores.
create or replace function public.update_my_profile(p_full_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v text := btrim(coalesce(p_full_name, ''));
begin
  if auth.uid() is null then
    raise exception 'Entre no sistema para continuar.';
  end if;
  if char_length(v) < 2 or char_length(v) > 80 then
    raise exception 'O nome deve ter entre 2 e 80 caracteres.';
  end if;
  update public.profiles set full_name = v where id = auth.uid();
  if not found then
    raise exception 'Perfil não encontrado.';
  end if;
end $$;
revoke all on function public.update_my_profile(text) from public, anon;
grant execute on function public.update_my_profile(text) to authenticated;
