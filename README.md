# JB Escalas

App web interno do Grupo JB Pescados para cadastrar lojas, funcionários e turnos e gerar escalas 5x2 sem deixar as lojas descobertas.

Stack: Vite + React 19 + TypeScript (estrito) + Tailwind 4 + Supabase (Postgres, Auth, RLS) + React Hook Form + Zod + Vitest + Playwright.

> **Aviso:** os parâmetros trabalhistas que acompanham o sistema são **demonstrativos e não validados pelo RH**. Enquanto o RH ou a assessoria trabalhista não os confirmar (Configurações → Regras trabalhistas → "Validado pelo RH"), nenhuma escala pode ser aprovada oficialmente. O app não garante conformidade jurídica.

## Pré-requisitos
- Node 22+ (testado com Node 24) e npm
- Docker (para o Supabase local)

## Executar localmente
```bash
npm install
npx supabase start          # sobe o Supabase local e aplica as migrations
npx supabase db reset       # (opcional) recria o banco e carrega supabase/seed.sql
cp .env.example .env.local  # preencha VITE_SUPABASE_ANON_KEY com o valor de `npx supabase status`
npm run dev                 # http://localhost:5173
```

Usuários de **desenvolvimento** (criados só pelo `seed.sql`; a senha vale apenas no ambiente local):

| Perfil | E-mail | Senha |
|---|---|---|
| Administrador | `admin@demo.local` | `demo1234` |
| Gestor (loja de Bangu) | `gestor@demo.local` | `demo1234` |

O seed cria 4 unidades, 12 funcionários fictícios, turnos, coberturas e cenários: Bangu (viável, com 2 folgas fixas e 1 férias futura), Águas Claras (inviável: 3 pessoas para 4 por dia) e VK.

> **Windows:** rode `vitest` e `playwright` pelo **PowerShell** ou terminal do VS Code com o caminho `D:\...` em maiúsculo. No Git Bash o vitest falha com "failed to find the current suite" (veja `docs/DECISIONS.md`).

## Comandos
| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento |
| `npm run typecheck` | TypeScript sem emitir |
| `npm run lint` | oxlint |
| `npm test` | testes unitários do domínio (não precisam de banco) |
| `npm run test:audit` | auditoria pesada do motor (~1,5 min) |
| `npm run test:db` | testes de integração, RLS e aprovação (precisam do Supabase local e de `npx supabase functions serve`, no PowerShell) |
| `npm run test:e2e` | Playwright funcional (precisa do Supabase local e de `npx supabase functions serve`; sobe o app sozinho) |
| `npm run test:visual` | capturas de tela, acessibilidade (axe), 7 larguras de tela e exemplos de exportação (~2 min) |
| `npm run build` | build de produção em `dist/` |

## Configurar o Supabase na nuvem (depende de você)
1. Crie o projeto no Supabase e copie a **URL** e a chave **anon/publishable**.
2. `npx supabase link --project-ref <ref>` e `npx supabase db push` (aplica `supabase/migrations/`). **Não** rode `seed.sql` em produção.
3. `npx supabase functions deploy create-user` (criação de usuários pelo app). Em *Authentication → Users*, crie **só o primeiro** usuário.
4. Promova o primeiro administrador no SQL Editor:
   `update public.profiles set role = 'admin' where id = '<uuid do usuário>';`
5. Em Configurações → Usuários, o administrador cria os demais e vincula os gestores às lojas.
6. Em *Authentication → URL Configuration*, informe a URL do site (para o link de recuperação de senha).
7. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no ambiente de build. **Nunca** use a `service_role` no front-end.
8. Peça ao RH para revisar/validar a regra trabalhista (ou crie as regras da empresa) antes do uso oficial.

## Build
`npm run build` gera `dist/`, que é estático e pode ser servido por qualquer hospedagem. O deploy não foi feito.

## Documentação
`docs/`: PRD, SPEC, BUSINESS_RULES, DATABASE, ARCHITECTURE, TEST_PLAN, TASKS, DECISIONS, PROGRESS. Instruções para novas sessões do Claude Code: `CLAUDE.md`.

## Exportação
Tela da escala → **Exportar**: 5 modelos (semanal, mensal, detalhada, individual, relatório gerencial), formatos PDF, Excel, imagem (PNG), impressão e texto para WhatsApp, com pré-visualização do arquivo real. Exemplos em `docs/exemplos-exportacao/`. Design System em `docs/DESIGN_SYSTEM.md`.
