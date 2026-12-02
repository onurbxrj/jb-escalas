-- Dias e horários de pico: mínimo de pessoas do setor de turno durante uma janela.

create table public.store_peaks (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  department_id uuid not null references public.departments (id),
  -- exatamente um: recorrente (dia da semana) ou data específica
  weekday smallint check (weekday between 0 and 6),
  peak_date date,
  start_time time not null,
  end_time time not null,
  min_count int not null check (min_count > 0),
  created_at timestamptz not null default now(),
  check ((weekday is null) <> (peak_date is null)),
  check (end_time > start_time),
  unique nulls not distinct (store_id, department_id, weekday, peak_date, start_time, end_time)
);

alter table public.store_peaks enable row level security;
create policy store_peaks_all on public.store_peaks for all to authenticated
  using (public.has_store_access(store_id)) with check (public.has_store_access(store_id));
revoke all on public.store_peaks from anon;
grant select, insert, update, delete on public.store_peaks to authenticated;

-- troca atômica (security invoker: RLS continua valendo)
create or replace function public.replace_peaks(p_store uuid, p_rows jsonb) returns void
language plpgsql set search_path = public as $$
begin
  if not public.has_store_access(p_store) then
    raise exception 'Sem permissão para esta loja.';
  end if;
  delete from public.store_peaks where store_id = p_store;
  insert into public.store_peaks (store_id, department_id, weekday, peak_date, start_time, end_time, min_count)
  select p_store, (r ->> 'department_id')::uuid, (r ->> 'weekday')::smallint, (r ->> 'peak_date')::date,
         (r ->> 'start_time')::time, (r ->> 'end_time')::time, (r ->> 'min_count')::int
  from jsonb_array_elements(p_rows) r;
end $$;
revoke all on function public.replace_peaks(uuid, jsonb) from public, anon;
grant execute on function public.replace_peaks(uuid, jsonb) to authenticated;

-- a escala guarda o pico do momento em que foi gerada
alter table public.schedules add column peaks_snapshot jsonb;

-- guarda das escalas (versão de 20260101000007) + pico imutável na aprovada
create or replace function public.schedules_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('aprovada', 'substituida') then
      raise exception 'Escalas aprovadas ou substituídas fazem parte do histórico e não podem ser excluídas.';
    end if;
    return old;
  end if;
  if old.deleted_at is not null then
    raise exception 'Esta escala foi excluída e não pode ser alterada.';
  end if;
  if new.deleted_at is not null and old.status in ('aprovada', 'substituida') then
    raise exception 'Escalas aprovadas ou substituídas fazem parte do histórico e não podem ser excluídas.';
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
       or new.rules_snapshot is distinct from old.rules_snapshot
       or new.peaks_snapshot is distinct from old.peaks_snapshot then
      raise exception 'Escala aprovada não pode ser alterada; crie uma nova versão.';
    end if;
  end if;
  if old.status in ('substituida', 'cancelada') and new.status is distinct from old.status then
    raise exception 'Escalas substituídas ou canceladas não mudam de situação.';
  end if;
  return new;
end $$;

-- nova versão (versão de 20260101000003) + cópia do pico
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
                                rules_snapshot, peaks_snapshot, generation_status, notes)
  values (s.store_id, s.period_start, s.period_end, next_version, s.id, 'rascunho', auth.uid(),
          s.rules_snapshot, s.peaks_snapshot, s.generation_status, s.notes)
  returning id into new_id;

  insert into public.schedule_entries (schedule_id, employee_id, employee_name, department_id, job_role_id,
                                       date, kind, shift_id, start_minutes, end_minutes, break_minutes, note)
  select new_id, employee_id, employee_name, department_id, job_role_id,
         date, kind, shift_id, start_minutes, end_minutes, break_minutes, note
    from public.schedule_entries where schedule_id = p_id;
  return new_id;
end $$;
