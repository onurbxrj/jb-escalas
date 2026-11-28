-- SEED DE DESENVOLVIMENTO. Dados FICTÍCIOS. Nunca aplicar em produção.
-- Usuários locais: admin@demo.local / gestor@demo.local — senha "demo1234" (apenas ambiente local).

do $$
declare
  admin_id uuid := '00000000-0000-0000-0000-0000000000a1';
  mgr_id uuid := '00000000-0000-0000-0000-0000000000b1';
  s_bangu uuid := '10000000-0000-0000-0000-000000000001';
  s_ac uuid := '10000000-0000-0000-0000-000000000002';
  s_vk uuid := '10000000-0000-0000-0000-000000000003';
  s_central uuid := '10000000-0000-0000-0000-000000000004';
  sid uuid;
  d_peix uuid; d_acou uuid; d_caixa uuid;
  r_peixeiro uuid; r_aprendiz uuid; r_balc uuid; r_acou uuid; r_caixa uuid;
  sh_open uuid; sh_mid uuid; sh_close uuid;
  n int;
begin
  -- usuários
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values
   ('00000000-0000-0000-0000-000000000000', admin_id, 'authenticated', 'authenticated', 'admin@demo.local',
    crypt('demo1234', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
    '{"full_name":"Administrador Demo"}', now(), now(), '', '', '', ''),
   ('00000000-0000-0000-0000-000000000000', mgr_id, 'authenticated', 'authenticated', 'gestor@demo.local',
    crypt('demo1234', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
    '{"full_name":"Gestor Demo (Bangu)"}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', now(), now(), now()
  from auth.users u where u.id in (admin_id, mgr_id);
  update public.profiles set role = 'admin' where id = admin_id;

  -- lojas
  insert into public.stores (id, name, code, manager_name) values
    (s_bangu, 'Peixaria JB de Bangu', 'BANGU', 'Responsável Demo 1'),
    (s_ac, 'Peixaria Águas Claras', 'AGUAS', 'Responsável Demo 2'),
    (s_vk, 'Peixaria & Açougue VK', 'VK', 'Responsável Demo 3'),
    (s_central, 'Central Administrativa', 'CENTRAL', 'Responsável Demo 4');
  insert into public.user_store_access (user_id, store_id) values (mgr_id, s_bangu);

  -- horários: seg–sáb 07:00–19:00, domingo 07:00–14:00 (loja Central: seg–sex 08:00–18:00)
  insert into public.store_hours (store_id, weekday, is_open, open_time, close_time)
  select s.id, w, true, time '07:00', case when w = 6 then time '14:00' else time '19:00' end
  from public.stores s, generate_series(0, 6) w where s.id <> s_central;
  insert into public.store_hours (store_id, weekday, is_open, open_time, close_time)
  select s_central, w, w < 5, case when w < 5 then time '08:00' end, case when w < 5 then time '18:00' end
  from generate_series(0, 6) w;

  select id into d_peix from public.departments where name = 'Peixaria';
  select id into d_acou from public.departments where name = 'Açougue';
  select id into d_caixa from public.departments where name = 'Caixa';
  select id into r_peixeiro from public.job_roles where name = 'Peixeiro';
  select id into r_aprendiz from public.job_roles where name = 'Aprendiz de peixeiro';
  select id into r_balc from public.job_roles where name = 'Balconista';
  select id into r_acou from public.job_roles where name = 'Açougueiro';
  select id into r_caixa from public.job_roles where name = 'Operador de caixa';

  -- turnos (demonstrativos) para cada loja
  for sid in select id from public.stores loop
    insert into public.shifts (store_id, name, start_time, end_time, break_minutes) values
      (sid, 'Abertura', time '07:00', time '16:24', 60),
      (sid, 'Intermediário', time '08:00', time '17:24', 60),
      (sid, 'Fechamento', time '09:36', time '19:00', 60);
  end loop;

  -- Bangu: CENÁRIO VIÁVEL (8 funcionários; 2 com folga fixa; 1 com férias futuras)
  select id into sh_open from public.shifts where store_id = s_bangu and name = 'Abertura';
  for n in 1..6 loop
    insert into public.employees (store_id, full_name, department_id, job_role_id, weekly_minutes,
      day_off_type, default_shift_id, fixed_days_off)
    values (s_bangu, 'Funcionário Demo ' || lpad(n::text, 2, '0'), d_peix,
      case when n = 6 then r_aprendiz else r_peixeiro end, 2640,
      case when n in (1, 2) then 'fixa' else 'rotativa' end, sh_open,
      case n when 1 then '{2}'::smallint[] when 2 then '{3}'::smallint[] else '{}'::smallint[] end);
  end loop;
  for n in 7..8 loop
    insert into public.employees (store_id, full_name, department_id, job_role_id, weekly_minutes, default_shift_id)
    values (s_bangu, 'Funcionário Demo ' || lpad(n::text, 2, '0'), d_caixa, r_caixa, 2640, sh_open);
  end loop;
  insert into public.employee_unavailability (employee_id, kind, start_date, end_date, note)
  select id, 'ferias', current_date + 7, current_date + 20, 'Férias demonstrativas'
  from public.employees where store_id = s_bangu and full_name = 'Funcionário Demo 05';

  select id into sh_close from public.shifts where store_id = s_bangu and name = 'Fechamento';
  insert into public.coverage_requirements (store_id, weekday, department_id, shift_id, min_count)
  select s_bangu, w, d_peix, sh_open, 2 from generate_series(0, 6) w;
  insert into public.coverage_requirements (store_id, weekday, department_id, shift_id, min_count)
  select s_bangu, w, d_peix, sh_close, 2 from generate_series(0, 6) w;
  insert into public.coverage_requirements (store_id, weekday, department_id, shift_id, min_count)
  select s_bangu, w, d_caixa, sh_open, 1 from generate_series(0, 6) w;

  -- Águas Claras: CENÁRIO INVIÁVEL (3 funcionários para 4 por dia)
  select id into sh_open from public.shifts where store_id = s_ac and name = 'Abertura';
  for n in 9..11 loop
    insert into public.employees (store_id, full_name, department_id, job_role_id, weekly_minutes, default_shift_id)
    values (s_ac, 'Funcionário Demo ' || lpad(n::text, 2, '0'), d_peix, r_peixeiro, 2640, sh_open);
  end loop;
  insert into public.coverage_requirements (store_id, weekday, department_id, shift_id, min_count)
  select s_ac, w, d_peix, sh_open, 4 from generate_series(0, 6) w;

  -- VK: 1 funcionário
  select id into sh_open from public.shifts where store_id = s_vk and name = 'Abertura';
  insert into public.employees (store_id, full_name, department_id, job_role_id, weekly_minutes, default_shift_id)
  values (s_vk, 'Funcionário Demo 12', d_acou, r_acou, 2640, sh_open);
  insert into public.coverage_requirements (store_id, weekday, department_id, shift_id, min_count)
  select s_vk, w, d_acou, sh_open, 1 from generate_series(0, 4) w;
end $$;

-- Feriados nacionais de data fixa (exemplos para desenvolvimento)
insert into public.holidays (holiday_date, name) values
  ('2026-12-25', 'Natal'),
  ('2027-01-01', 'Confraternização Universal'),
  ('2027-04-21', 'Tiradentes'),
  ('2027-05-01', 'Dia do Trabalho')
on conflict do nothing;
