-- Reforço de segurança e integridade (auditoria):
--  * aprovação confere o snapshot de regras com o cadastro e refaz no servidor as violações mais graves;
--  * gravações "apaga e insere" viram operações atômicas;
--  * loja/período de uma escala nunca mudam; funções internas não são chamáveis pelo cliente.

-- 1) loja, período e versão de uma escala são imutáveis em qualquer status
create or replace function public.schedules_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('aprovada', 'substituida') then
      raise exception 'Escalas aprovadas ou substituídas fazem parte do histórico e não podem ser excluídas.';
    end if;
    return old;
  end if;
  if new.store_id <> old.store_id or new.period_start <> old.period_start
     or new.period_end <> old.period_end or new.version <> old.version then
    raise exception 'Loja, período e versão de uma escala não podem ser alterados.';
  end if;
  if new.status = 'aprovada' and old.status is distinct from 'aprovada'
     and coalesce(current_setting('app.approving', true), '') <> 'on' then
    raise exception 'Escalas só podem ser aprovadas pela função de aprovação.';
  end if;
  if old.status = 'aprovada' then
    if new.status not in ('aprovada', 'substituida')
       or new.rules_snapshot is distinct from old.rules_snapshot then
      raise exception 'Escala aprovada não pode ser alterada; crie uma nova versão.';
    end if;
  end if;
  if old.status in ('substituida', 'cancelada') and new.status is distinct from old.status then
    raise exception 'Escalas substituídas ou canceladas não mudam de situação.';
  end if;
  return new;
end $$;

-- 2) verificação independente, no servidor, das violações obrigatórias mais graves.
--    (descanso entre jornadas, dias consecutivos e rodízio de domingos continuam validados só no cliente.)
create or replace function public.schedule_hard_violations(p_id uuid) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  s public.schedules;
  n int;
begin
  select * into s from public.schedules where id = p_id;
  with r as (
    select x ->> 'id' as id,
           coalesce((x ->> 'isDefault')::boolean, false) as is_default,
           (x ->> 'dailyMaxMinutes')::int as daily,
           (x ->> 'minBreakMinutes')::int as min_break,
           (x ->> 'weeklyMaxMinutes')::int as weekly,
           (x ->> 'workDays')::int as work_days
    from jsonb_array_elements(s.rules_snapshot -> 'rules') x
  ),
  ent as (
    select e.employee_id, e.date,
           coalesce(e.break_minutes, 0) as brk,
           (e.end_minutes - e.start_minutes - coalesce(e.break_minutes, 0)) as net,
           emp.status, emp.fixed_days_off, emp.weekly_minutes,
           rr.daily, rr.min_break, rr.weekly, rr.work_days
    from public.schedule_entries e
    join public.employees emp on emp.id = e.employee_id
    left join lateral (
      select * from (
        select r.*, 1 as pr from r where r.id = emp.work_rule_id::text
        union all select r.*, 2 from r where r.is_default
        union all select r.*, 3 from r
      ) q order by pr limit 1
    ) rr on true
    where e.schedule_id = p_id and e.kind = 'trabalho'
  )
  select
    (select count(*) from ent where status <> 'ativo')
  + (select count(*) from ent where exists (
       select 1 from public.employee_unavailability u
       where u.employee_id = ent.employee_id and ent.date between u.start_date and u.end_date))
  + (select count(*) from ent where (extract(isodow from date)::int - 1) = any (fixed_days_off))
  + (select count(*) from ent where net > daily or brk < min_break)
  + (select count(*) from (
       select employee_id, date_trunc('week', date) as w, count(*) as c, sum(net) as m,
              min(work_days) as wd, min(weekly_minutes) as wm, min(weekly) as wk
       from ent group by 1, 2) g
     where c > wd or m > least(wm, wk))
  into n;
  return coalesce(n, 0);
end $$;
revoke all on function public.schedule_hard_violations(uuid) from public, anon, authenticated;

-- 3) aprovação: confere snapshot x cadastro e refaz a verificação no servidor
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

-- 4) gravações atômicas (security invoker: RLS continua valendo)
create or replace function public.replace_schedule_entries(p_schedule uuid, p_entries jsonb) returns void
language plpgsql as $$
begin
  delete from public.schedule_entries where schedule_id = p_schedule;
  insert into public.schedule_entries (schedule_id, employee_id, employee_name, department_id, job_role_id,
                                       date, kind, shift_id, start_minutes, end_minutes, break_minutes, note)
  select p_schedule, (e ->> 'employee_id')::uuid, e ->> 'employee_name',
         nullif(e ->> 'department_id', '')::uuid, nullif(e ->> 'job_role_id', '')::uuid,
         (e ->> 'date')::date, e ->> 'kind', nullif(e ->> 'shift_id', '')::uuid,
         (e ->> 'start_minutes')::int, (e ->> 'end_minutes')::int, (e ->> 'break_minutes')::int, e ->> 'note'
  from jsonb_array_elements(p_entries) e;
end $$;

create or replace function public.replace_coverage(p_store uuid, p_rows jsonb) returns void
language plpgsql as $$
begin
  if not public.has_store_access(p_store) then
    raise exception 'Sem permissão para esta loja.';
  end if;
  delete from public.coverage_requirements where store_id = p_store;
  insert into public.coverage_requirements (store_id, weekday, department_id, job_role_id, shift_id, min_count)
  select p_store, (r ->> 'weekday')::smallint, (r ->> 'department_id')::uuid,
         nullif(r ->> 'job_role_id', '')::uuid, (r ->> 'shift_id')::uuid, (r ->> 'min_count')::int
  from jsonb_array_elements(p_rows) r
  where (r ->> 'min_count')::int > 0;
end $$;

create or replace function public.set_user_store_access(p_user uuid, p_stores uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Somente administradores podem alterar acessos.';
  end if;
  delete from public.user_store_access where user_id = p_user;
  insert into public.user_store_access (user_id, store_id) select p_user, unnest(p_stores);
end $$;

revoke all on function public.replace_schedule_entries(uuid, jsonb) from public, anon;
revoke all on function public.replace_coverage(uuid, jsonb) from public, anon;
revoke all on function public.set_user_store_access(uuid, uuid[]) from public, anon;
grant execute on function public.replace_schedule_entries(uuid, jsonb) to authenticated;
grant execute on function public.replace_coverage(uuid, jsonb) to authenticated;
grant execute on function public.set_user_store_access(uuid, uuid[]) to authenticated;

-- 5) função de gatilho do Auth não deve ser chamável pelo cliente
revoke all on function public.handle_new_user() from public, anon, authenticated;
