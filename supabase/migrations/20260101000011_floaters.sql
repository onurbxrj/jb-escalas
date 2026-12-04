-- Folguista: funcionário da loja de origem que também cobre folgas em outras lojas.
-- Configuração só pelo administrador (set_floater). O gestor de uma loja coberta recebe só o necessário
-- pela função floater_context (sem telefone nem observações do cadastro).

create table public.employee_cover_stores (
  employee_id uuid not null references public.employees (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  primary key (employee_id, store_id)
);

create table public.employee_fixed_days (
  employee_id uuid not null references public.employees (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  store_id uuid not null references public.stores (id) on delete cascade,
  primary key (employee_id, weekday)
);

-- funções além da do cadastro (par setor + função), válidas em todas as lojas onde a pessoa trabalha
create table public.employee_extra_roles (
  employee_id uuid not null references public.employees (id) on delete cascade,
  department_id uuid not null references public.departments (id),
  job_role_id uuid not null references public.job_roles (id),
  primary key (employee_id, department_id, job_role_id)
);

-- situação "Em outra loja" nas escalas
alter table public.schedule_entries drop constraint schedule_entries_kind_check;
alter table public.schedule_entries add constraint schedule_entries_kind_check
  check (kind in ('trabalho', 'folga', 'ferias', 'afastamento', 'indisponivel', 'outra_loja'));

-- quem enxerga a configuração: quem acessa a origem ou uma das lojas cobertas
create or replace function public.can_see_floater(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees e where e.id = p_employee and public.has_store_access(e.store_id))
      or exists (select 1 from public.employee_cover_stores c where c.employee_id = p_employee and public.has_store_access(c.store_id))
$$;
revoke all on function public.can_see_floater(uuid) from public, anon;
grant execute on function public.can_see_floater(uuid) to authenticated;

alter table public.employee_cover_stores enable row level security;
alter table public.employee_fixed_days enable row level security;
alter table public.employee_extra_roles enable row level security;
create policy cover_select on public.employee_cover_stores for select to authenticated using (public.can_see_floater(employee_id));
create policy fixed_select on public.employee_fixed_days for select to authenticated using (public.can_see_floater(employee_id));
create policy roles_select on public.employee_extra_roles for select to authenticated using (public.can_see_floater(employee_id));
revoke all on public.employee_cover_stores, public.employee_fixed_days, public.employee_extra_roles from anon;
grant select on public.employee_cover_stores, public.employee_fixed_days, public.employee_extra_roles to authenticated;

-- grava lojas cobertas, dias fixos e funções extras de uma vez (só administrador)
create or replace function public.set_floater(p_employee uuid, p_stores uuid[], p_fixed jsonb, p_roles jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  home uuid;
  stores uuid[] := coalesce(p_stores, '{}');
  f jsonb;
  r jsonb;
  role_dept uuid;
begin
  if not public.is_admin() then
    raise exception 'Somente administradores podem configurar folguistas.';
  end if;
  select store_id into home from public.employees where id = p_employee for update;
  if not found then
    raise exception 'Funcionário não encontrado.';
  end if;
  if home = any (stores) then
    raise exception 'A loja de origem não entra na lista de lojas cobertas.';
  end if;

  delete from public.employee_cover_stores where employee_id = p_employee;
  delete from public.employee_fixed_days where employee_id = p_employee;
  delete from public.employee_extra_roles where employee_id = p_employee;

  insert into public.employee_cover_stores (employee_id, store_id) select p_employee, unnest(stores);

  -- sem loja coberta, dia fixo não tem sentido: a pessoa trabalha só na origem
  if cardinality(stores) > 0 then
    for f in select * from jsonb_array_elements(coalesce(p_fixed, '[]'::jsonb)) loop
      if not ((f ->> 'store_id')::uuid = home or (f ->> 'store_id')::uuid = any (stores)) then
        raise exception 'O dia fixo precisa ser na loja de origem ou numa loja coberta.';
      end if;
      insert into public.employee_fixed_days (employee_id, weekday, store_id)
      values (p_employee, (f ->> 'weekday')::smallint, (f ->> 'store_id')::uuid);
    end loop;
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_roles, '[]'::jsonb)) loop
    select department_id into role_dept from public.job_roles where id = (r ->> 'job_role_id')::uuid;
    if not found then
      raise exception 'Função não encontrada.';
    end if;
    if role_dept is not null and role_dept <> (r ->> 'department_id')::uuid then
      raise exception 'A função escolhida não pertence ao setor informado.';
    end if;
    insert into public.employee_extra_roles (employee_id, department_id, job_role_id)
    values (p_employee, (r ->> 'department_id')::uuid, (r ->> 'job_role_id')::uuid)
    on conflict do nothing;
  end loop;
end $$;
revoke all on function public.set_floater(uuid, uuid[], jsonb, jsonb) from public, anon;
grant execute on function public.set_floater(uuid, uuid[], jsonb, jsonb) to authenticated;

-- Tudo o que a escala de uma loja precisa saber dos folguistas que a envolvem (origem ou coberta):
-- dados de escala da pessoa, configuração, ausências e o que ela já tem nas outras lojas (21 dias antes até o fim).
create or replace function public.floater_context(p_store uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ids uuid[];
  related uuid[];
begin
  if not public.has_store_access(p_store) then
    raise exception 'Sem permissão para esta loja.';
  end if;
  select coalesce(array_agg(distinct e.id), '{}') into ids
  from public.employees e
  join public.employee_cover_stores c on c.employee_id = e.id
  where e.store_id = p_store or c.store_id = p_store;
  select coalesce(array_agg(distinct s), '{}') into related from (
    select e.store_id s from public.employees e where e.id = any (ids)
    union select c.store_id from public.employee_cover_stores c where c.employee_id = any (ids)
  ) x;
  return jsonb_build_object(
    'floaters', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'full_name', e.full_name, 'store_id', e.store_id, 'department_id', e.department_id,
        'job_role_id', e.job_role_id, 'weekly_minutes', e.weekly_minutes, 'fixed_days_off', e.fixed_days_off,
        'preferred_days_off', e.preferred_days_off, 'work_rule_id', e.work_rule_id, 'status', e.status,
        'default_shift_id', case when e.store_id = p_store then e.default_shift_id end,
        'cover_store_ids', (select coalesce(jsonb_agg(c.store_id order by c.store_id), '[]') from public.employee_cover_stores c where c.employee_id = e.id),
        'fixed', (select coalesce(jsonb_agg(jsonb_build_object('weekday', f.weekday, 'store_id', f.store_id) order by f.weekday), '[]') from public.employee_fixed_days f where f.employee_id = e.id),
        'roles', (select coalesce(jsonb_agg(jsonb_build_object('department_id', r.department_id, 'job_role_id', r.job_role_id)), '[]') from public.employee_extra_roles r where r.employee_id = e.id)
      ) order by e.full_name)
      from public.employees e where e.id = any (ids)), '[]'),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name)) from public.stores s where s.id = any (related)), '[]'),
    'schedules', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'store_id', s.store_id, 'period_start', s.period_start, 'period_end', s.period_end, 'status', s.status, 'version', s.version))
      from public.schedules s
      where s.store_id = any (related) and s.store_id <> p_store and s.deleted_at is null
        and s.status in ('rascunho', 'em_revisao', 'aprovada') and s.period_start <= p_to and s.period_end >= p_from - 21), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('schedule_id', se.schedule_id, 'employee_id', se.employee_id, 'date', se.date, 'kind', se.kind,
        'shift_id', se.shift_id, 'start_minutes', se.start_minutes, 'end_minutes', se.end_minutes, 'break_minutes', se.break_minutes,
        'department_id', se.department_id, 'job_role_id', se.job_role_id))
      from public.schedule_entries se join public.schedules s on s.id = se.schedule_id
      where se.employee_id = any (ids) and s.store_id <> p_store and s.deleted_at is null
        and s.status in ('rascunho', 'em_revisao', 'aprovada') and se.date between p_from - 21 and p_to), '[]'),
    'absences', coalesce((
      select jsonb_agg(jsonb_build_object('employee_id', u.employee_id, 'kind', u.kind, 'start_date', u.start_date, 'end_date', u.end_date))
      from public.employee_unavailability u where u.employee_id = any (ids) and u.start_date <= p_to and u.end_date >= p_from - 21), '[]')
  );
end $$;
revoke all on function public.floater_context(uuid, date, date) from public, anon;
grant execute on function public.floater_context(uuid, date, date) to authenticated;

-- entradas: o folguista pode entrar na escala de uma loja que cobre (versão de 20260101000007 + essa regra)
create or replace function public.entries_guard() returns trigger
language plpgsql as $$
declare
  sch public.schedules;
  emp_store uuid;
  sid uuid;
begin
  sid := case when tg_op = 'DELETE' then old.schedule_id else new.schedule_id end;
  select * into sch from public.schedules where id = sid;
  if not found then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if sch.deleted_at is not null then
    raise exception 'Esta escala foi excluída e não pode ser alterada.';
  end if;
  if sch.status not in ('rascunho', 'em_revisao') then
    raise exception 'Somente escalas em rascunho ou revisão podem ter entradas alteradas.';
  end if;
  if tg_op <> 'DELETE' then
    if new.shift_id is not null and not exists (
      select 1 from public.shifts s where s.id = new.shift_id and s.store_id = sch.store_id) then
      raise exception 'O turno precisa pertencer à loja da escala.';
    end if;
    if tg_op = 'INSERT' then
      select store_id into emp_store from public.employees where id = new.employee_id;
      if emp_store is distinct from sch.store_id and not exists (
        select 1 from public.employee_cover_stores c where c.employee_id = new.employee_id and c.store_id = sch.store_id) then
        raise exception 'O funcionário precisa pertencer à loja da escala (ou cobrir folgas nela).';
      end if;
    end if;
    if new.date < sch.period_start - 7 or new.date > sch.period_end + 7 then
      raise exception 'Data da entrada fora do período da escala.';
    end if;
  end if;
  -- qualquer edição invalida a validação anterior
  update public.schedules set validated_at = null, updated_at = now() where id = sch.id and validated_at is not null;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- aprovação: o folguista aparece nas escalas de mais de uma loja (trabalho, folga ou "Em outra loja").
-- Na mesma loja, qualquer sobreposição continua sendo conflito (duas versões aprovadas do mesmo período);
-- entre lojas, só há conflito se a pessoa TRABALHA nas duas no mesmo dia. (versão de 20260101000005 + essa regra)
create or replace function public.approve_schedule(p_id uuid, p_justification text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.schedules;
  parent public.schedules;
  pending_rules int;
  server_violations int;
begin
  if not public.is_admin() then
    raise exception 'Somente administradores podem aprovar escalas.';
  end if;

  select * into s from public.schedules where id = p_id;
  if not found then raise exception 'Escala não encontrada.'; end if;
  perform pg_advisory_xact_lock(hashtext(s.store_id::text));
  select * into s from public.schedules where id = p_id for update;

  if s.status not in ('rascunho', 'em_revisao') then
    raise exception 'Somente rascunhos ou escalas em revisão podem ser aprovados.';
  end if;
  if s.validated_at is null then
    raise exception 'A escala precisa ser validada antes da aprovação (validação pendente).';
  end if;
  if s.hard_violation_count > 0 then
    raise exception 'A escala possui % violação(ões) obrigatória(s) e não pode ser aprovada.', s.hard_violation_count;
  end if;
  if s.rules_snapshot is null or jsonb_typeof(s.rules_snapshot -> 'rules') <> 'array'
     or jsonb_array_length(s.rules_snapshot -> 'rules') = 0 then
    raise exception 'A escala não possui o registro das regras aplicadas.';
  end if;
  select count(*) into pending_rules
    from jsonb_array_elements(s.rules_snapshot -> 'rules') r
    where coalesce((r ->> 'rhValidated')::boolean, false) = false;
  if pending_rules > 0 then
    raise exception 'Há regras trabalhistas não validadas pelo RH; a aprovação oficial está bloqueada.';
  end if;
  -- o snapshot gravado pelo cliente precisa corresponder às regras cadastradas e validadas hoje
  if exists (
    select 1
    from jsonb_array_elements(s.rules_snapshot -> 'rules') x
    left join public.work_rules w on w.id::text = x ->> 'id'
    where w.id is null or not w.rh_validated or not w.active
       or w.weekly_max_minutes is distinct from (x ->> 'weeklyMaxMinutes')::int
       or w.daily_max_minutes is distinct from (x ->> 'dailyMaxMinutes')::int
       or w.work_days is distinct from (x ->> 'workDays')::int
       or w.max_consecutive_days is distinct from (x ->> 'maxConsecutiveDays')::int
       or w.min_break_minutes is distinct from (x ->> 'minBreakMinutes')::int
       or w.min_rest_minutes is distinct from (x ->> 'minRestBetweenShiftsMinutes')::int
       or w.sunday_off_every_weeks is distinct from (x ->> 'sundayOffEveryWeeks')::int
  ) then
    raise exception 'As regras registradas na escala não conferem com as regras cadastradas e validadas pelo RH. Gere a escala novamente.';
  end if;
  server_violations := public.schedule_hard_violations(p_id);
  if server_violations > 0 then
    raise exception 'A verificação do servidor encontrou % violação(ões) obrigatória(s) (funcionário inativo, ausência, folga fixa, jornada ou dias da semana). Valide e corrija a escala.', server_violations;
  end if;
  if s.deficit_count > 0 then
    if p_justification is null or length(trim(p_justification)) < 10 then
      raise exception 'Há déficit operacional: informe uma justificativa (mínimo de 10 caracteres) para aprovar.';
    end if;
  end if;

  if s.parent_id is not null then
    select * into parent from public.schedules where id = s.parent_id for update;
    if found and parent.status = 'aprovada' then
      update public.schedules set status = 'substituida' where id = parent.id;
    end if;
  end if;

  if exists (
    select 1
    from public.schedule_entries a
    join public.schedules sa on sa.id = a.schedule_id
    join public.schedule_entries b on b.employee_id = a.employee_id and b.date = a.date
    join public.schedules sb on sb.id = b.schedule_id
    where a.schedule_id = p_id
      and sb.status = 'aprovada' and sb.id <> p_id
      and a.date between sa.period_start and sa.period_end
      and b.date between sb.period_start and sb.period_end
      and (sa.store_id = sb.store_id or (a.kind = 'trabalho' and b.kind = 'trabalho'))
  ) then
    raise exception 'Já existe escala aprovada que conflita com este período para os mesmos funcionários.';
  end if;

  perform set_config('app.approving', 'on', true);
  update public.schedules
     set status = 'aprovada',
         approved_by = auth.uid(),
         approved_at = now(),
         deficit_accepted = (s.deficit_count > 0),
         justification = coalesce(nullif(trim(p_justification), ''), justification)
   where id = p_id;
  perform set_config('app.approving', 'off', true);
end $$;
