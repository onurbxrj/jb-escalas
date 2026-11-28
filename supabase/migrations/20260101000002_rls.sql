-- RLS: admin vê tudo; gestor só as lojas de user_store_access.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.active)
$$;

create or replace function public.has_store_access(p_store uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.user_store_access u
    join public.profiles p on p.id = u.user_id
    where u.user_id = auth.uid() and u.store_id = p_store and p.active)
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.has_store_access(uuid) from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.has_store_access(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.user_store_access enable row level security;
alter table public.stores enable row level security;
alter table public.store_hours enable row level security;
alter table public.departments enable row level security;
alter table public.job_roles enable row level security;
alter table public.work_rules enable row level security;
alter table public.shifts enable row level security;
alter table public.employees enable row level security;
alter table public.employee_transfers enable row level security;
alter table public.employee_unavailability enable row level security;
alter table public.coverage_requirements enable row level security;
alter table public.schedules enable row level security;
alter table public.schedule_entries enable row level security;

-- profiles / acesso
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_admin_write on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy usa_select on public.user_store_access for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy usa_admin_write on public.user_store_access for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- lojas
create policy stores_select on public.stores for select to authenticated using (public.has_store_access(id));
create policy stores_admin_write on public.stores for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy store_hours_select on public.store_hours for select to authenticated
  using (public.has_store_access(store_id));
create policy store_hours_admin_write on public.store_hours for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- cadastros globais: leitura para autenticados, escrita admin
create policy departments_select on public.departments for select to authenticated using (true);
create policy departments_admin_write on public.departments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy job_roles_select on public.job_roles for select to authenticated using (true);
create policy job_roles_admin_write on public.job_roles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy work_rules_select on public.work_rules for select to authenticated using (true);
create policy work_rules_admin_write on public.work_rules for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- por loja
create policy shifts_all on public.shifts for all to authenticated
  using (public.has_store_access(store_id)) with check (public.has_store_access(store_id));
create policy employees_select on public.employees for select to authenticated
  using (public.has_store_access(store_id));
create policy employees_insert on public.employees for insert to authenticated
  with check (public.has_store_access(store_id));
create policy employees_update on public.employees for update to authenticated
  using (public.has_store_access(store_id)) with check (public.has_store_access(store_id));
create policy employees_delete on public.employees for delete to authenticated
  using (public.is_admin());

create policy transfers_select on public.employee_transfers for select to authenticated
  using (public.has_store_access(from_store_id) or public.has_store_access(to_store_id));

create policy unavailability_all on public.employee_unavailability for all to authenticated
  using (exists (select 1 from public.employees e where e.id = employee_id and public.has_store_access(e.store_id)))
  with check (exists (select 1 from public.employees e where e.id = employee_id and public.has_store_access(e.store_id)));

create policy coverage_all on public.coverage_requirements for all to authenticated
  using (public.has_store_access(store_id)) with check (public.has_store_access(store_id));

-- escalas: rascunhos editáveis pelo gestor da loja; aprovação só via RPC
create policy schedules_select on public.schedules for select to authenticated
  using (public.has_store_access(store_id));
create policy schedules_insert on public.schedules for insert to authenticated
  with check (public.has_store_access(store_id) and status in ('rascunho', 'em_revisao'));
create policy schedules_update on public.schedules for update to authenticated
  using (public.has_store_access(store_id) and status in ('rascunho', 'em_revisao'))
  with check (public.has_store_access(store_id) and status in ('rascunho', 'em_revisao', 'cancelada'));
create policy schedules_delete on public.schedules for delete to authenticated
  using (public.has_store_access(store_id) and status in ('rascunho', 'cancelada'));

create policy entries_select on public.schedule_entries for select to authenticated
  using (exists (select 1 from public.schedules s where s.id = schedule_id and public.has_store_access(s.store_id)));
create policy entries_write on public.schedule_entries for all to authenticated
  using (exists (select 1 from public.schedules s where s.id = schedule_id and public.has_store_access(s.store_id)))
  with check (exists (select 1 from public.schedules s where s.id = schedule_id and public.has_store_access(s.store_id)));

-- grants: anon não acessa nada
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
