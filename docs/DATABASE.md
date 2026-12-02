# Banco de dados

Ver `supabase/migrations/`. Tabelas: profiles, user_store_access, stores, store_hours, departments, job_roles, employees, employee_transfers, employee_unavailability, shifts, coverage_requirements, store_peaks, work_rules, schedules, schedule_entries.

- PK uuid; FKs; `created_at/updated_at`; `active`.
- `has_store_access(store_id)` / `is_admin()` (security definer) sustentam todas as policies RLS.
- Triggers de integridade loja↔setor/turno/funcionário e imutabilidade de escalas aprovadas.
- RPCs: `approve_schedule`, `create_revision`, `delete_shift`, `delete_schedule`.
- Exclusão lógica (`deleted_at`) em `shifts` e `schedules`: o registro fica no banco, some das telas e não aceita mais alterações.
- Seed (`supabase/seed.sql`) só para desenvolvimento.

## Migrations
1. schema; 2. RLS; 3. RPCs (approve_schedule, create_revision, transfer_employee); 4. dados de referencia (regra demonstrativa NAO validada); 5. hardening (aprovacao confere snapshot x cadastro e refaz verificacoes no servidor; gravacoes atomicas replace_schedule_entries/replace_coverage/set_user_store_access; loja e periodo imutaveis); 6. feriados e `profile_names`; 7. exclusão lógica de turnos e escalas (`deleted_at`, `delete_shift`, `delete_schedule`; nome de turno único só entre os não excluídos).
