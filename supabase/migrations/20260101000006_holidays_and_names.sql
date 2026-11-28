-- Feriados cadastrados (destacados nas escalas e nos documentos exportados) e nomes de responsáveis.

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null,
  name text not null check (length(trim(name)) > 0),
  -- null = vale para todas as lojas
  store_id uuid references public.stores (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique nulls not distinct (holiday_date, store_id)
);
create index holidays_date_idx on public.holidays (holiday_date);

alter table public.holidays enable row level security;
create policy holidays_select on public.holidays for select to authenticated
  using (store_id is null or public.has_store_access(store_id));
create policy holidays_admin_write on public.holidays for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.holidays to authenticated;
revoke all on public.holidays from anon;

-- Nome (e só o nome) de quem criou ou aprovou escalas que o usuário pode ver.
-- Não expõe papel, situação nem perfis de quem não participa de escalas acessíveis.
create or replace function public.profile_names(p_ids uuid[])
returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name
  from public.profiles p
  where p.id = any (p_ids)
    and (
      p.id = auth.uid()
      or public.is_admin()
      or exists (
        select 1 from public.schedules s
        where (s.created_by = p.id or s.approved_by = p.id) and public.has_store_access(s.store_id)
      )
    )
$$;
revoke all on function public.profile_names(uuid[]) from public, anon;
grant execute on function public.profile_names(uuid[]) to authenticated;
