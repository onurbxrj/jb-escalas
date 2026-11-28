-- RPCs transacionais: aprovação, nova versão e transferência.

create or replace function public.approve_schedule(p_id uuid, p_justification text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.schedules;
  parent public.schedules;
  pending_rules int;
begin
  if not public.is_admin() then
    raise exception 'Somente administradores podem aprovar escalas.';
  end if;

  select * into s from public.schedules where id = p_id;
  if not found then raise exception 'Escala não encontrada.'; end if;
  -- trava a loja inteira: duas aprovações simultâneas se serializam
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
  if s.deficit_count > 0 then
    if p_justification is null or length(trim(p_justification)) < 10 then
      raise exception 'Há déficit operacional: informe uma justificativa (mínimo de 10 caracteres) para aprovar.';
    end if;
  end if;

  -- a versão anterior (pai) aprovada passa a substituída
  if s.parent_id is not null then
    select * into parent from public.schedules where id = s.parent_id for update;
    if found and parent.status = 'aprovada' then
      update public.schedules set status = 'substituida' where id = parent.id;
    end if;
  end if;

  -- nenhuma outra aprovada pode cobrir o mesmo funcionário nas mesmas datas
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

create or replace function public.create_revision(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s public.schedules;
  new_id uuid;
  next_version int;
begin
  select * into s from public.schedules where id = p_id;
  if not found or not public.has_store_access(s.store_id) then
    raise exception 'Escala não encontrada ou sem permissão.';
  end if;
  if s.status <> 'aprovada' then
    raise exception 'Somente escalas aprovadas geram nova versão.';
  end if;
  if exists (select 1 from public.schedules where parent_id = p_id and status in ('rascunho', 'em_revisao')) then
    raise exception 'Já existe uma nova versão em rascunho para esta escala.';
  end if;
  select coalesce(max(version), 0) + 1 into next_version
    from public.schedules
   where store_id = s.store_id and period_start = s.period_start and period_end = s.period_end;

  insert into public.schedules (store_id, period_start, period_end, version, parent_id, status, created_by,
                                rules_snapshot, generation_status, notes)
  values (s.store_id, s.period_start, s.period_end, next_version, s.id, 'rascunho', auth.uid(),
          s.rules_snapshot, s.generation_status, s.notes)
  returning id into new_id;

  insert into public.schedule_entries (schedule_id, employee_id, employee_name, department_id, job_role_id,
                                       date, kind, shift_id, start_minutes, end_minutes, break_minutes, note)
  select new_id, employee_id, employee_name, department_id, job_role_id,
         date, kind, shift_id, start_minutes, end_minutes, break_minutes, note
    from public.schedule_entries where schedule_id = p_id;
  return new_id;
end $$;

create or replace function public.transfer_employee(p_employee uuid, p_to_store uuid, p_on date, p_notes text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  e public.employees;
begin
  select * into e from public.employees where id = p_employee for update;
  if not found or not public.has_store_access(e.store_id) or not public.has_store_access(p_to_store) then
    raise exception 'Funcionário ou loja de destino não encontrados, ou sem permissão.';
  end if;
  if e.store_id = p_to_store then
    raise exception 'O funcionário já pertence a esta loja.';
  end if;
  insert into public.employee_transfers (employee_id, from_store_id, to_store_id, transferred_on, notes)
  values (e.id, e.store_id, p_to_store, coalesce(p_on, current_date), p_notes);
  -- turnos são por loja: limpa os vínculos; escalas aprovadas guardam snapshot e não mudam
  update public.employees
     set store_id = p_to_store, default_shift_id = null, allowed_shift_ids = '{}'
   where id = e.id;
end $$;

revoke all on function public.approve_schedule(uuid, text) from public, anon;
revoke all on function public.create_revision(uuid) from public, anon;
revoke all on function public.transfer_employee(uuid, uuid, date, text) from public, anon;
grant execute on function public.approve_schedule(uuid, text) to authenticated;
grant execute on function public.create_revision(uuid) to authenticated;
grant execute on function public.transfer_employee(uuid, uuid, date, text) to authenticated;
