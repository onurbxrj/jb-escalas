-- Dados de referência (não são dados de lojas nem de pessoas): setores, funções e a regra DEMONSTRATIVA.
-- A regra nasce com rh_validated = false: bloqueia a aprovação oficial até o RH confirmar/ajustar os parâmetros.

insert into public.departments (name) values
  ('Peixaria'), ('Açougue'), ('Caixa'), ('Delivery'), ('Estoque'),
  ('Serviços gerais'), ('Administrativo'), ('Financeiro'), ('Gerência')
on conflict (name) do nothing;

insert into public.job_roles (name, department_id)
select r.name, d.id
from (values
  ('Peixeiro', 'Peixaria'),
  ('Aprendiz de peixeiro', 'Peixaria'),
  ('Balconista', null),
  ('Açougueiro', 'Açougue'),
  ('Auxiliar de açougue', 'Açougue'),
  ('Operador de caixa', 'Caixa'),
  ('Atendente de delivery', 'Delivery'),
  ('Separador de pedidos', 'Delivery'),
  ('Estoquista', 'Estoque'),
  ('Auxiliar de serviços gerais', 'Serviços gerais'),
  ('Gerente', 'Gerência'),
  ('Auxiliar administrativo', 'Administrativo'),
  ('Assistente financeiro', 'Financeiro')
) as r(name, dept)
left join public.departments d on d.name = r.dept
on conflict (name) do nothing;

insert into public.work_rules (
  name, weekly_max_minutes, daily_max_minutes, work_days, max_consecutive_days,
  min_break_minutes, min_rest_minutes, sunday_off_every_weeks, require_consecutive_days_off,
  valid_from, valid_to, is_default, rh_validated, legal_reference, notes)
select
  'DEMONSTRATIVA 5x2 — NÃO VALIDADA PELO RH', 2640, 600, 5, 6, 60, 660, 3, false,
  date '2026-01-01', null, true, false,
  'Parâmetros demonstrativos; confirmar com RH/assessoria trabalhista e convenção coletiva.',
  'Substitua ou valide estes parâmetros antes de aprovar escalas oficiais.'
where not exists (select 1 from public.work_rules);
