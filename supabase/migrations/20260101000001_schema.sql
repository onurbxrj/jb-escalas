-- JB Escalas — schema base. Dias da semana: 0=segunda … 6=domingo. Durações em minutos.

create extension if not exists pgcrypto;

-- ============ utilitários ============
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ============ perfis e acesso ============
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  role text not null default 'manager' check (role in ('admin', 'manager')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  code text not null unique check (length(trim(code)) > 0),
  manager_name text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_store_access (
  user_id uuid not null references public.profiles (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, store_id)
);

create table public.store_hours (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  is_open boolean not null default true,
  open_time time,
  close_time time,
  unique (store_id, weekday),
  check (not is_open or (open_time is not null and close_time is not null and close_time > open_time))
);

-- ============ setores, funções, regras ============
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.job_roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  department_id uuid references public.departments (id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.work_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  weekly_max_minutes int not null check (weekly_max_minutes > 0),
  daily_max_minutes int not null check (daily_max_minutes > 0),
  work_days smallint not null check (work_days between 1 and 7),
  max_consecutive_days smallint not null check (max_consecutive_days between 1 and 14),
  min_break_minutes int not null check (min_break_minutes >= 0),
  min_rest_minutes int not null check (min_rest_minutes >= 0),
  sunday_off_every_weeks smallint not null check (sunday_off_every_weeks >= 1),
  require_consecutive_days_off boolean not null default false,
  valid_from date not null,
  valid_to date,
  is_default boolean not null default false,
  rh_validated boolean not null default false,
  legal_reference text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from)
);

-- ============ turnos ============
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id),
  name text not null check (length(trim(name)) > 0),
  start_time time not null,
  end_time time not null,
  break_minutes int not null default 60 check (break_minutes >= 0),
  net_minutes int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, name),
  check (end_time > start_time)
);

create or replace function public.shifts_compute() returns trigger
language plpgsql as $$
begin
  new.net_minutes := (extract(epoch from (new.end_time - new.start_time)) / 60)::int - new.break_minutes;
  if new.net_minutes <= 0 then
    raise exception 'O intervalo não pode ser maior ou igual à jornada do turno.';
  end if;
  return new;
end $$;
create trigger shifts_compute before insert or update on public.shifts
  for each row execute function public.shifts_compute();

-- ============ funcionários ============
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id),
  full_name text not null check (length(trim(full_name)) > 0),
  registration text,
  admission_date date,
  phone text,
  department_id uuid not null references public.departments (id),
  job_role_id uuid not null references public.job_roles (id),
  weekly_minutes int not null check (weekly_minutes > 0 and weekly_minutes <= 3000),
  regime text not null default '5x2' check (regime in ('5x2')),
  day_off_type text not null default 'rotativa' check (day_off_type in ('fixa', 'rotativa', 'preferencial')),
  default_shift_id uuid references public.shifts (id),
  allowed_shift_ids uuid[] not null default '{}',
  fixed_days_off smallint[] not null default '{}',
  preferred_days_off smallint[] not null default '{}',
  time_restrictions text,
  work_rule_id uuid references public.work_rules (id),
  status text not null default 'ativo' check (status in ('ativo', 'inativo', 'ferias', 'afastado')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index employees_store_idx on public.employees (store_id, status);

create table public.employee_transfers (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id),
  from_store_id uuid not null references public.stores (id),
  to_store_id uuid not null references public.stores (id),
  transferred_on date not null default current_date,
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_store_id <> to_store_id)
);

create table public.employee_unavailability (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  kind text not null check (kind in ('ferias', 'afastamento', 'indisponivel')),
  start_date date not null,
  end_date date not null,
  note text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index employee_unavailability_idx on public.employee_unavailability (employee_id, start_date, end_date);

-- ============ cobertura ============
create table public.coverage_requirements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id),
  weekday smallint not null check (weekday between 0 and 6),
  department_id uuid not null references public.departments (id),
  job_role_id uuid references public.job_roles (id),
  shift_id uuid not null references public.shifts (id),
  min_count int not null check (min_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (store_id, weekday, department_id, job_role_id, shift_id)
);

-- ============ escalas ============
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id),
  period_start date not null,
  period_end date not null,
  version int not null default 1 check (version >= 1),
  parent_id uuid references public.schedules (id),
  status text not null default 'rascunho'
    check (status in ('rascunho', 'em_revisao', 'aprovada', 'substituida', 'cancelada')),
  created_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  justification text,
  rules_snapshot jsonb,
  validation jsonb,
  validated_at timestamptz,
  generation_status text,
  hard_violation_count int not null default 0,
  deficit_count int not null default 0,
  deficit_accepted boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, period_start, period_end, version),
  check (period_end >= period_start)
);
create index schedules_store_idx on public.schedules (store_id, status);

create table public.schedule_entries (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  employee_id uuid not null references public.employees (id),
  -- snapshot: preserva o histórico mesmo após transferências/alterações cadastrais
  employee_name text not null,
  department_id uuid references public.departments (id),
  job_role_id uuid references public.job_roles (id),
  date date not null,
  kind text not null check (kind in ('trabalho', 'folga', 'ferias', 'afastamento', 'indisponivel')),
  shift_id uuid references public.shifts (id),
  start_minutes int,
  end_minutes int,
  break_minutes int,
  note text,
  unique (schedule_id, employee_id, date),
  check (kind <> 'trabalho' or (start_minutes is not null and end_minutes is not null and end_minutes > start_minutes))
);
create index schedule_entries_emp_idx on public.schedule_entries (employee_id, date);

-- updated_at
create trigger t_upd_profiles before update on public.profiles for each row execute function public.set_updated_at();
create trigger t_upd_stores before update on public.stores for each row execute function public.set_updated_at();
create trigger t_upd_departments before update on public.departments for each row execute function public.set_updated_at();
create trigger t_upd_job_roles before update on public.job_roles for each row execute function public.set_updated_at();
create trigger t_upd_work_rules before update on public.work_rules for each row execute function public.set_updated_at();
create trigger t_upd_shifts before update on public.shifts for each row execute function public.set_updated_at();
create trigger t_upd_employees before update on public.employees for each row execute function public.set_updated_at();
create trigger t_upd_coverage before update on public.coverage_requirements for each row execute function public.set_updated_at();
create trigger t_upd_schedules before update on public.schedules for each row execute function public.set_updated_at();

-- novo usuário do Auth => perfil de gestor sem acesso a lojas (promoção a admin é manual)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ integridade entre loja, setor, função e turno ============
create or replace function public.employees_integrity() returns trigger
language plpgsql as $$
declare
  role_dept uuid;
  bad int;
begin
  select department_id into role_dept from public.job_roles where id = new.job_role_id;
  if role_dept is not null and role_dept <> new.department_id then
    raise exception 'A função escolhida não pertence ao setor do funcionário.';
  end if;
  if new.default_shift_id is not null and not exists (
    select 1 from public.shifts s where s.id = new.default_shift_id and s.store_id = new.store_id) then
    raise exception 'O turno padrão precisa pertencer à loja do funcionário.';
  end if;
  select count(*) into bad from unnest(new.allowed_shift_ids) a(id)
    where not exists (select 1 from public.shifts s where s.id = a.id and s.store_id = new.store_id);
  if bad > 0 then
    raise exception 'Todos os turnos permitidos precisam pertencer à loja do funcionário.';
  end if;
  if exists (select 1 from unnest(new.fixed_days_off || new.preferred_days_off) d(x) where x < 0 or x > 6) then
    raise exception 'Dias de folga devem estar entre 0 (segunda) e 6 (domingo).';
  end if;
  return new;
end $$;
create trigger employees_integrity before insert or update on public.employees
  for each row execute function public.employees_integrity();

create or replace function public.coverage_integrity() returns trigger
language plpgsql as $$
declare
  role_dept uuid;
begin
  if not exists (select 1 from public.shifts s where s.id = new.shift_id and s.store_id = new.store_id) then
    raise exception 'O turno da cobertura precisa pertencer à mesma loja.';
  end if;
  if new.job_role_id is not null then
    select department_id into role_dept from public.job_roles where id = new.job_role_id;
    if role_dept is not null and role_dept <> new.department_id then
      raise exception 'A função da cobertura não pertence ao setor informado.';
    end if;
  end if;
  return new;
end $$;
create trigger coverage_integrity before insert or update on public.coverage_requirements
  for each row execute function public.coverage_integrity();

-- ============ imutabilidade de escalas aprovadas ============
create or replace function public.schedules_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('aprovada', 'substituida') then
      raise exception 'Escalas aprovadas ou substituídas fazem parte do histórico e não podem ser excluídas.';
    end if;
    return old;
  end if;
  -- só a função approve_schedule pode levar uma escala a "aprovada"
  if new.status = 'aprovada' and old.status is distinct from 'aprovada'
     and coalesce(current_setting('app.approving', true), '') <> 'on' then
    raise exception 'Escalas só podem ser aprovadas pela função de aprovação.';
  end if;
  if old.status = 'aprovada' then
    if new.status not in ('aprovada', 'substituida') then
      raise exception 'Escala aprovada não pode ser alterada; crie uma nova versão.';
    end if;
    if new.store_id <> old.store_id or new.period_start <> old.period_start or new.period_end <> old.period_end
       or new.rules_snapshot is distinct from old.rules_snapshot or new.version <> old.version then
      raise exception 'Escala aprovada não pode ser alterada; crie uma nova versão.';
    end if;
  end if;
  if old.status in ('substituida', 'cancelada') and new.status is distinct from old.status then
    raise exception 'Escalas substituídas ou canceladas não mudam de situação.';
  end if;
  return new;
end $$;
create trigger schedules_guard before update or delete on public.schedules
  for each row execute function public.schedules_guard();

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
create trigger entries_guard before insert or update or delete on public.schedule_entries
  for each row execute function public.entries_guard();
