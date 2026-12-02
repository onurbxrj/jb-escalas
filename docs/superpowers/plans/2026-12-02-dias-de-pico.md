# Dias e horários de pico — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Antes de gerar a escala, dizer em quais dias e horários a loja precisa de mais gente, e o gerador montar a escala para atender.

**Architecture:** Pico é uma exigência por **janela de horário** (setor, dia, das X às Y, mínimo N). Conta quem está de turno durante a janela inteira. Reaproveita o ciclo da cobertura: entra em `computeCoverage`, então motor, validação, diagnóstico e aprovação enxergam a mesma conta. A cobertura mínima por turno continua igual.

**Tech Stack:** o do projeto; migration 9; nenhuma biblioteca nova.

**Spec:** pedido de 2026-12-02: "antes de gerar eu queria poder definir os dias que preciso de mais gente, que é horário de pico da loja".

## Decisões (confirmar antes de executar)

1. **Dois tipos, na mesma tela:** pico **que se repete** (ex.: todo sábado, 10h–14h) salvo na loja; e pico **de uma data** (ex.: 24/12). Data específica **substitui** o recorrente do mesmo setor no dia; não soma.
2. **O intervalo conta como presença.** O app não sabe a que horas cada um para; a tela avisa.
3. **Pico é meta, não regra obrigatória:** falta vira déficit e pede justificativa na aprovação, como a cobertura. Nunca quebra folga, descanso ou jornada para atender.
4. **Sem previsão automática** de movimento: quem sabe do pico informa.

## Global Constraints

- As mesmas do plano `2026-12-02-escala-manual.md`.
- Mudança no motor: `npm run test:audit` com o oráculo reimplementando a regra do pico de forma independente.
- Sem pico cadastrado, o resultado do motor não muda (teste de regressão com os cenários atuais).
- RLS igual à da cobertura: gestor só na própria loja.

## Review Focus

1. Janela que nenhum turno cobre inteira (ex.: 10h–21h): avisar no cadastro, pois nunca será atendida.
2. Pico maior que a equipe do setor: o motor informa quantos faltam; não trava nem passa do limite de tempo.
3. Data em que a loja fecha, ou janela fora do horário da loja: recusar no cadastro.
4. Editar uma escala salva depois de mudar o pico da loja: a escala usa o pico **do momento em que foi gerada**.
5. Pico e cobertura no mesmo dia: a mesma pessoa pode atender aos dois, sem contar em dobro dentro de cada um.

---

### Task 1: Dados

**Files:** Create `supabase/migrations/20260101000009_peaks.sql`; Modify `types.ts`, `mappers.ts`, `db.ts`, `schedules.ts`, `types/database.ts`; Test `database.db.test.ts`.

**Interfaces:**
- Produces: `interface Peak { departmentId: string; weekday: number | null; date: DateStr | null; start: number; end: number; minCount: number }` (exatamente um entre `weekday` e `date`); `ScheduleContext.peaks?: Peak[]`; tabela `store_peaks` (`store_id`, `department_id`, `weekday`, `peak_date`, `start_time`, `end_time`, `min_count > 0`, `check` de um só entre `weekday` e `peak_date`, `end_time > start_time`); coluna `schedules.peaks_snapshot jsonb` (imutável após aprovada); RPC `replace_peaks(p_store, p_rows)` atômica.

- [ ] Testes de banco que falham: gestor grava só na loja dele; linha com `weekday` e `peak_date` juntos é recusada; janela invertida é recusada; `peaks_snapshot` de escala aprovada não muda.
- [ ] Migration, RLS, mappers; `buildGenerationInput` carrega os picos, `saveGeneratedDraft` grava o snapshot, `create_revision` o copia, `loadSchedule` lê dele.
- [ ] `test:db` PASS; commit.

### Task 2: Cobertura de pico no domínio

**Files:** Create `src/domain/scheduling/peaks.ts`, `peaks.test.ts`; Modify `validateSchedule.ts`.

**Interfaces:**
- Produces: `peaksOn(peaks: Peak[], date: DateStr): Peak[]` (data específica vence a recorrente do setor); `computePeaks(ctx: ScheduleContext, entries: Entry[], range: DateRange): { cells: PeakCell[]; missing: number }`, com `PeakCell { date; departmentId; start; end; required; assigned }`; `ValidationResult.peaks: PeakCell[]`.

- [ ] Testes que falham: turno 07:00–16:24 conta para 10:00–14:00 e não para 14:00–18:00; data substitui recorrente; sem picos, `missing` é 0; horário manual da célula vale mais que o do turno.
- [ ] Implementar; `deficit_count` da escala passa a somar a falta de pico; `npm test` PASS; commit.

### Task 3: Motor

**Files:** Modify `engine.ts`, `audit/oracle.ts`, `audit/scenarios.ts`, `audit/engine.audit.test.ts`, `engine.test.ts`.

- [ ] Testes que falham: com pico sábado 10–14 para 3 pessoas, as 3 trabalham sábado em turno que cobre a janela; `viavel` só se pico e cobertura forem atendidos; `inviavel_comprovado` quando o setor tem menos gente disponível que o pico; sem pico, resultado idêntico ao de hoje.
- [ ] Na pontuação, cada pessoa faltante no pico pesa `SCORE_DEFICIT`; na escolha do turno do dia, desempata quem cobre a janela (depois da necessidade de cobertura).
- [ ] `proveInfeasible` e `weekLowerBound` consideram o pico só com prova agregada (pessoas disponíveis no dia e setor).
- [ ] `test:audit` PASS, com a mesma taxa de casos resolvidos sem pico; commit.

### Task 4: Tela, antes de gerar

**Files:** Create `src/features/schedules/PeakEditor.tsx`; Modify `NewSchedulePage.tsx`, `StoresPage.tsx`, `help/topics.ts`.

- [ ] No passo "Configurar": cartão **"Dias e horários de pico"** com a lista (dia, setor, horário, mínimo), **"Adicionar pico"** (repete toda semana **ou** data), editar e remover; botão "Salvar na loja".
- [ ] Mostrar antes de gerar: "Sábado 10:00–14:00: pede 3, há 4 pessoas do setor disponíveis". Se faltar gente, dizer quantas.
- [ ] Validações do Review Focus 1 e 3, em português.
- [ ] e2e: criar pico de sábado, gerar, conferir que o dia recebeu a equipe; remover. `test:visual` PASS; commit.

### Task 5: Mostrar o pico na escala e nos documentos

**Files:** Modify `ScheduleGrid.tsx`, `CoveragePanel.tsx`, `ScheduleParts.tsx`, `domain/export/build.ts` e testes.

- [ ] Cabeçalho do dia com o selo "Pico" e, se faltar gente, "Pico: faltam N"; `CoveragePanel` lista as janelas; diagnóstico fala da falta.
- [ ] Relatório gerencial inclui os picos (margens e órfãos: `npm test`; rasterizar e olhar).
- [ ] Verificação completa, docs e commit.

## Fora deste plano

Previsão por vendas, horário de intervalo por pessoa e pico por função (só por setor).
