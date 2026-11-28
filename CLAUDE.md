# JB Escalas — instruções permanentes
App interno (Grupo JB Pescados) para gerar escalas 5x2. Stack: Vite + React 19 + TS estrito + Tailwind 4 + Supabase (local via Docker) + Zod + RHF + Vitest + Playwright.

- Ler antes: docs/PRD.md, SPEC.md, BUSINESS_RULES.md, TASKS.md, PROGRESS.md. Continuar da primeira tarefa pendente.
- Domínio (`src/domain`) é TS puro e determinístico; TDD (teste primeiro). Minutos inteiros; datas `YYYY-MM-DD`.
- Regras trabalhistas são parâmetros com vigência; demonstrativas até validação do RH. Nunca flexibilizar hard constraints silenciosamente.
- Nunca expor service_role no front. RLS em tudo. Seed só em dev.
- Fora do MVP: ver docs/PRD.md.
- Comandos: `npm run dev|typecheck|lint|test|test:db|test:audit|test:e2e|build`, `npx supabase start|db reset`. No Windows rode vitest/playwright pelo PowerShell (D: maiúsculo).
- Atualizar TASKS.md e PROGRESS.md ao fim de cada fase. UI e mensagens em português.
- Ao mexer no motor (src/domain/scheduling), rode `npm run test:audit`: oráculo independente + cenários plantados + força bruta.
- UI: usar SOMENTE os tokens de `src/index.css` e os componentes de `src/components/ui` (ver docs/DESIGN_SYSTEM.md). Texto colorido usa as variantes `*-fg`. Nome acessível de botão começa pelo texto visível. Rode `npm run test:visual` ao mexer em telas.
- Exportação: um único modelo (`src/domain/export/build.ts`) alimenta PDF, PNG, pré-visualização e texto. Ao mudar layout de PDF, rode `npm test` (margens, órfãos) e inspecione o resultado (rasterize e olhe).
