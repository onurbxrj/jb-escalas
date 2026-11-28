# Plano de testes
- Unitários (Vitest, domínio): TEST-003..015, 021..023, 026..029.
- Validação/aprovação: 016, 017, 024, 030.
- Banco/RLS (contra Supabase local): 001, 002, 018, 019, 020, 031, 032, 033.
- UI/impressão: 025 + e2e Playwright do fluxo completo.

Critério de aprovação: `npm run typecheck && npm run lint && npm run test && npm run build` verdes; e2e verde antes da entrega.

## Execução
Unitários: `npm test` (59). Banco/RLS: `npm run test:db` (11, exige Supabase local). E2E: `npm run test:e2e` (7). Resultados em docs/PROGRESS.md.
