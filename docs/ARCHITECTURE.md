# Arquitetura
SPA React + Supabase (Postgres/Auth/RLS). Sem backend próprio.

- `src/domain/`: TS puro (cálculos, validação, motor). Sem React/Supabase.
- `src/services/`: acesso ao Supabase.
- `src/features/<módulo>/`: páginas e formulários.
- `src/components/`: ui, layout, shared.
- Fluxo da escala: serviço monta entrada → motor → `validateSchedule` → grava rascunho → RPC aprova.
- Validador único (`validateSchedule`) usado pelo motor, pela edição manual e antes da aprovação.
