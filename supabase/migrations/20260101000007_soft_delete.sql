-- Exclusão lógica (soft delete) de turnos e escalas.
-- O registro continua no banco (histórico, auditoria, nomes em escalas antigas), mas some das telas.

-- ============ turnos ============
alter table public.shifts add column deleted_at timestamptz;

-- o nome só precisa ser único entre os turnos não excluídos (permite recriar "Abertura")
alter table public.shifts drop constraint shifts_store_id_name_key;
create unique index shifts_store_name_live on public.shifts (store_id, name) where deleted_at is null;

-- turno excluído não volta a ser editado nem reativado
create or replace function public.shifts_deleted_guard() returns trigger
language plpgsql as $$
begin
  if old.deleted_at is not null then
    raise exception 'Este turno foi excluído e não pode ser alterado.';
  end if;
  if new.deleted_at is not null then
    new.active := false;
  end if;
  return new;
end $$;
create trigger shifts_deleted_guard before update on public.shifts
  for each row execute function public.shifts_deleted_guard();

-- Exclui o turno e o retira da cobertura mínima e dos cadastros de funcionários.
-- security invoker: valem as políticas RLS de quem chama (só lojas autorizadas).
create or replace function public.delete_shift(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update public.shifts set deleted_at = now(), active = false where id = p_id and deleted_at is null;
  if not found then
    raise exception 'Turno não encontrado ou sem permissão.';
  end if;
  delete from public.coverage_requirements where shift_id = p_id;
  update public.employees
     set default_shift_id = case when default_shift_id = p_id then null else default_shift_id end,
         allowed_shift_ids = array_remove(allowed_shift_ids, p_id)
   where default_shift_id = p_id or p_id = any (allowed_shift_ids);
end $$;
revoke all on function public.delete_shift(uuid) from public, anon;
grant execute on function public.delete_shift(uuid) to authenticated;

-- ============ escalas ============
alter table public.schedules add column deleted_at timestamptz;

-- guarda das escalas (versão de 20260101000005) + regras de exclusão lógica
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
       or new.rules_snapshot is distinct from old.rules_snapshot then
      raise exception 'Escala aprovada não pode ser alterada; crie uma nova versão.';
    end if;
  end if;
  if old.status in ('substituida', 'cancelada') and new.status is distinct from old.status then
    raise exception 'Escalas substituídas ou canceladas não mudam de situação.';
  end if;
  return new;
end $$;

-- entradas de escala excluída não mudam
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
      if emp_store is distinct from sch.store_id then
        raise exception 'O funcionário precisa pertencer à loja da escala.';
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

-- Exclui (logicamente) rascunho, escala em revisão ou cancelada. Aprovadas/substituídas são histórico.
create or replace function public.delete_schedule(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.schedules;
begin
  select * into s from public.schedules where id = p_id and deleted_at is null for update;
  if not found or not public.has_store_access(s.store_id) then
    raise exception 'Escala não encontrada ou sem permissão.';
  end if;
  if s.status not in ('rascunho', 'em_revisao', 'cancelada') then
    raise exception 'Escalas aprovadas ou substituídas fazem parte do histórico e não podem ser excluídas.';
  end if;
  update public.schedules set deleted_at = now() where id = p_id;
end $$;
revoke all on function public.delete_schedule(uuid) from public, anon;
grant execute on function public.delete_schedule(uuid) to authenticated;
