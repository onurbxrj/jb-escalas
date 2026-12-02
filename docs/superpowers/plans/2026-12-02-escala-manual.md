# Escala manual e movimentação de funcionários — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar uma escala do zero, montá-la com poucos cliques, mover funcionários entre dias e incluir ou retirar pessoas de um rascunho.

**Architecture:** Nada de tela paralela: a escala manual nasce como um `GenerationResult` sem passar pelo motor e segue o caminho atual (grade → validação → rascunho → aprovação). As operações novas são funções puras em `src/domain/scheduling`; a grade ganha pincel e arrastar, e as duas telas (assistente e editor) usam as mesmas.

**Tech Stack:** o do projeto. Nenhuma dependência nova (arrastar com HTML5 nativo) e nenhuma migration.

**Spec:** pedido do usuário de 2026-12-02: "Não existe funcionalidade de criar escala manualmente, somente gera, sem possibilidade de alterar ou movimentar funcionários". Regras em `docs/BUSINESS_RULES.md`.

## O que já existe (não refazer)

- Clicar numa célula abre `CellDrawer`: trabalho/folga/indisponível, turno, horário livre, impacto e troca do **mesmo dia** entre duas pessoas. Vale em `/escalas/nova` (passo 2) e em rascunho ou revisão em `/escalas/:id`.
- Desfazer (`useEntryHistory`), alterações pendentes (`changedKeys`) e gravação atômica (`replace_schedule_entries`).
- Transferência entre **lojas**: tela de Funcionários. Fica fora deste plano.

## Global Constraints

- UI e mensagens em português; só tokens de `src/index.css` e componentes de `src/components/ui`; nome acessível de botão começa pelo texto visível.
- Domínio em TS puro, determinístico, teste primeiro; datas `YYYY-MM-DD`, minutos inteiros.
- Nunca flexibilizar regra obrigatória: operação manual pode criar conflito, que aparece na grade e bloqueia a aprovação. Nada é corrigido em silêncio.
- Escala aprovada continua imutável; edição só por "Criar nova versão".
- Todo gesto de arrastar tem alternativa por clique e teclado.
- Rodar `vitest` e `playwright` pelo PowerShell; `test:db` e `test:e2e` com `npx supabase functions serve` ligado. Fase fechada atualiza `TASKS.md` e `PROGRESS.md`.

## Review Focus

1. Férias, afastamento ou indisponibilidade: nunca é sobrescrita por arrastar nem pelo pincel; a operação não muda nada e avisa. (Task 2 e 4)
2. Arrastar para fora da grade, sobre a própria célula ou para célula sem lançamento: nada muda. (Task 2)
3. Incluir pessoa cuja regra própria não está no `rules_snapshot` da escala: recusar com mensagem, pois a validação usaria a regra errada. (Task 5)
4. Retirar a última pessoa da escala: recusar; escala vazia não faz sentido. (Task 5)
5. Trocar loja ou período depois de montar à mão: pedir confirmação antes de perder o trabalho. (Task 1)

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/domain/scheduling/manual.ts` (novo) | `blankSchedule`, `swapCells`, `paintCell`, `employeeWeekEntries`, `removeEmployee` |
| `src/domain/scheduling/manual.test.ts` (novo) | testes das funções acima |
| `src/domain/scheduling/types.ts` | status `'manual'` |
| `src/features/schedules/ScheduleParts.tsx` | selo do status `'manual'` |
| `src/features/schedules/ScheduleGrid.tsx` | arrastar e soltar |
| `src/features/schedules/BrushBar.tsx` (novo) | barra do pincel |
| `src/features/schedules/CellDrawer.tsx` | "mover para outro dia" |
| `src/features/schedules/ScheduleWorkspace.tsx` | liga pincel, arrastar e gaveta |
| `src/features/schedules/NewSchedulePage.tsx` | botão "Montar manualmente" |
| `src/features/schedules/ScheduleEditorPage.tsx` | incluir/retirar funcionário |
| `src/services/schedules.ts` | `loadSchedule` devolve quem pode ser incluído |
| `e2e/fluxo-completo.spec.ts` | fluxo manual completo |

---

### Task 1: Criar escala em branco

**Files:** Create `manual.ts`, `manual.test.ts`; Modify `types.ts`, `ScheduleParts.tsx`, `ScheduleParts.test.ts`, `NewSchedulePage.tsx`.

**Interfaces:**
- Produces: `employeeWeekEntries(emp: Employee, absences: Absence[], rangeStart: DateStr, rangeEnd: DateStr): Entry[]` (uma entrada por dia: ausência se houver, senão `folga`); `blankSchedule(input: GenerationInput): GenerationResult` com `status: 'manual'`; `GenerationStatus` ganha `'manual'`.

- [ ] **Step 1: testes que falham** em `manual.test.ts`

```ts
it('cria uma entrada por pessoa ativa e dia, em semanas completas', () => {
  const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a'), makeEmployee('b', { active: false })] }), periodStart: '2026-03-04', periodEnd: '2026-03-05' })
  expect([r.rangeStart, r.rangeEnd]).toEqual(['2026-03-02', '2026-03-08'])
  expect(r.entries).toHaveLength(7)
  expect(r.entries.every((e) => e.employeeId === 'a' && e.kind === 'folga')).toBe(true)
  expect(r.status).toBe('manual')
})
it('respeita férias já cadastradas', () => {
  const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a')], absences: [{ employeeId: 'a', kind: 'ferias', startDate: '2026-03-03', endDate: '2026-03-03' }] }), periodStart: '2026-03-02', periodEnd: '2026-03-08' })
  expect(r.entries.find((e) => e.date === '2026-03-03')?.kind).toBe('ferias')
})
it('traz os déficits de cobertura da escala vazia', () => {
  const r = blankSchedule({ ...makeContext({ employees: [makeEmployee('a')], coverages: everyDay('abertura', 1) }), periodStart: '2026-03-02', periodEnd: '2026-03-08' })
  expect(r.deficits).toHaveLength(7)
})
```

  E em `ScheduleParts.test.ts`: `expect(generationBadge('manual', true)).toEqual({ label: 'Montada manualmente', tone: 'neutral' })`.

- [ ] **Step 2:** `npx vitest run src/domain/scheduling/manual.test.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** implementar. `blankSchedule` usa `expandToFullWeeks` e `validateSchedule` (fonte única); `iterations: 0`, `diagnostics: []`.
- [ ] **Step 4:** em `NewSchedulePage`, botão secundário "Montar manualmente" abaixo de "GERAR ESCALA", com as mesmas condições de habilitação; leva ao passo 2. Com `canUndo` ou `dirtyKeys.size > 0`, "Voltar", "GERAR ESCALA", "Gerar novamente" e "Montar manualmente" abrem `ConfirmDialog` "Descartar a escala atual?" antes de substituir. No passo 2 manual, esconder "Gerar novamente".
- [ ] **Step 5:** corrigir no mesmo trecho: `edit.onApply` do assistente ignora `registerUnavailability`, embora a gaveta mostre a opção marcada. Usar a mesma chamada do editor (`addUnavailability`).
- [ ] **Step 6:** `npm test`, `npm run typecheck` → PASS; commit `feat(escalas): criação manual de escala`.

### Task 2: Mover lançamentos entre células (domínio)

**Files:** Modify `manual.ts`, `manual.test.ts`.

**Interfaces:**
- Produces: `type CellRef = { employeeId: string; date: DateStr }`; `swapCells(entries: Entry[], a: CellRef, b: CellRef): Entry[]` troca o conteúdo das duas células (mesmo dia ou dias diferentes, mesma pessoa ou não); devolve **a mesma referência** quando nada muda; `isMovable(e: Entry | undefined): boolean` (`trabalho` ou `folga`).

- [ ] **Step 1: testes que falham**

```ts
const list = [work('a', '2026-03-02'), off('a', '2026-03-03'), work('b', '2026-03-02', SHIFT_CLOSE), { employeeId: 'b', date: '2026-03-03', kind: 'ferias' as const }]
const at = (l: Entry[], id: string, d: string) => l.find((e) => e.employeeId === id && e.date === d)
it('move para outro dia da mesma pessoa', () => {
  const r = swapCells(list, { employeeId: 'a', date: '2026-03-02' }, { employeeId: 'a', date: '2026-03-03' })
  expect(at(r, 'a', '2026-03-03')?.shiftId).toBe('abertura')
  expect(at(r, 'a', '2026-03-02')?.kind).toBe('folga')
})
it('troca com outra pessoa no mesmo dia', () => {
  const r = swapCells(list, { employeeId: 'a', date: '2026-03-02' }, { employeeId: 'b', date: '2026-03-02' })
  expect(at(r, 'a', '2026-03-02')?.shiftId).toBe('fechamento')
  expect(at(r, 'b', '2026-03-02')?.shiftId).toBe('abertura')
})
it.each([
  ['ausência', { employeeId: 'b', date: '2026-03-03' }],
  ['a própria célula', { employeeId: 'a', date: '2026-03-02' }],
  ['célula sem lançamento', { employeeId: 'a', date: '2026-04-01' }],
])('não muda nada ao soltar sobre %s', (_n, target) => {
  expect(swapCells(list, { employeeId: 'a', date: '2026-03-02' }, target)).toBe(list)
})
it('nunca duplica nem perde lançamento', () => {
  const r = swapCells(list, { employeeId: 'a', date: '2026-03-02' }, { employeeId: 'a', date: '2026-03-03' })
  expect(r.map((e) => e.employeeId + e.date).sort()).toEqual(list.map((e) => e.employeeId + e.date).sort())
})
```

- [ ] **Step 2:** rodar → FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat(escalas): troca entre quaisquer células`.

### Task 3: Arrastar e soltar na grade, com alternativa por teclado

**Files:** Modify `ScheduleGrid.tsx`, `ScheduleWorkspace.tsx`, `CellDrawer.tsx`, `NewSchedulePage.tsx`, `ScheduleEditorPage.tsx`; Test `e2e/fluxo-completo.spec.ts`.

**Interfaces:**
- Consumes: `swapCells`, `isMovable`.
- Produces: `GridProps.onMove?: (from: CellRef, to: CellRef) => void`; `WorkspaceProps.edit.onMove(from, to)`; `CellDrawer` ganha `moveDays: { date: DateStr; label: string }[]` e `onMove: (date: DateStr) => void`.

- [ ] **Step 1:** célula com `draggable` só se `onMove` existe e `isMovable`. Soltar chama `onMove`; alvo válido recebe `outline-info`. Se `swapCells` devolver a mesma referência, `toast.warn('Nada foi movido', 'Férias, afastamento e indisponibilidade não podem ser movidos.')`; soltar na própria célula não avisa.
- [ ] **Step 2:** `CellDrawer`: campo "Mover para outro dia" (só dias da mesma semana com `isMovable`) e botão "Mover", igual ao bloco de troca. É a alternativa de teclado e celular.
- [ ] **Step 3:** teste e2e `'move a folga para outro dia e desfaz'`: por clique, abrir a folga de Ana, mover, conferir as duas células, "Desfazer", conferir o original; por arrastar (`locator.dragTo`), repetir e conferir. Rodar → FAIL antes do Step 1, PASS depois.
- [ ] **Step 4:** `npm run test:visual` (axe e 7 larguras) → PASS; commit `feat(escalas): mover funcionários na grade`.

### Task 4: Pincel para preencher rápido

**Files:** Create `BrushBar.tsx`; Modify `manual.ts`, `manual.test.ts`, `ScheduleWorkspace.tsx`.

**Interfaces:**
- Produces: `type Brush = { kind: 'folga' } | { kind: 'trabalho'; shift: Shift }`; `paintCell(entries: Entry[], cell: CellRef, brush: Brush): Entry[]` (mesma referência se for ausência ou se já for igual; preserva `note`).

- [ ] **Step 1: testes que falham**

```ts
const brush = { kind: 'trabalho' as const, shift: SHIFT_CLOSE }
it('aplica o turno com horários e intervalo do cadastro', () => {
  const r = paintCell([off('a', '2026-03-02')], { employeeId: 'a', date: '2026-03-02' }, brush)
  expect(r[0]).toMatchObject({ kind: 'trabalho', shiftId: 'fechamento', start: 576, end: 1140, breakMinutes: 60 })
})
it('folga limpa turno e horários', () => {
  expect(paintCell([work('a', '2026-03-02')], { employeeId: 'a', date: '2026-03-02' }, { kind: 'folga' })[0]).toEqual({ employeeId: 'a', date: '2026-03-02', kind: 'folga' })
})
it('não sobrescreve férias', () => {
  const l: Entry[] = [{ employeeId: 'a', date: '2026-03-02', kind: 'ferias' }]
  expect(paintCell(l, { employeeId: 'a', date: '2026-03-02' }, brush)).toBe(l)
})
```

- [ ] **Step 2:** rodar → FAIL; implementar; PASS.
- [ ] **Step 3:** `BrushBar` acima da grade, só em edição: `Segmented` com "Selecionar" (padrão, abre a gaveta), "Folga" e um item por turno ativo. Com pincel ativo, o clique pinta e Esc volta a "Selecionar". Cada clique é um passo do desfazer.
- [ ] **Step 4:** commit `feat(escalas): pincel de turnos`.

### Task 5: Incluir e retirar funcionário de um rascunho

**Files:** Modify `manual.ts`, `manual.test.ts`, `schedules.ts`, `ScheduleEditorPage.tsx`; Test `src/tests/database.db.test.ts`.

**Interfaces:**
- Consumes: `employeeWeekEntries`.
- Produces: `removeEmployee(entries: Entry[], employeeId: string): Entry[]` (mesma referência se for a última pessoa); `LoadedSchedule.available: Employee[]` (ativos da loja que não estão na escala).

- [ ] **Step 1: testes que falham:** `removeEmployee` tira só as entradas da pessoa; com uma única pessoa devolve a mesma referência.
- [ ] **Step 2:** `loadSchedule` busca também os funcionários ativos da loja; `ctx.employees`, ausências e histórico passam a incluí-los, e `available` os lista. `dataset` e a grade continuam mostrando só quem tem lançamento. Conferir que `validateSchedule` não muda para quem não tem lançamento (teste).
- [ ] **Step 3:** no editor (rascunho/revisão), botão "Incluir funcionário" → `Modal` com lista de `available`. Se `emp.ruleId` não estiver em `rules_snapshot.rules`, recusar: "Este funcionário usa uma regra que não faz parte desta escala. Crie uma nova escala para incluí-lo."
- [ ] **Step 4:** na gaveta da célula, "Retirar da escala" com `ConfirmDialog`; última pessoa: recusar com "A escala precisa ter ao menos um funcionário."
- [ ] **Step 5:** teste de banco: salvar com pessoa incluída e depois retirada grava exatamente as entradas esperadas; pessoa de outra loja é recusada pelo banco.
- [ ] **Step 6:** commit `feat(escalas): incluir e retirar funcionário do rascunho`.

### Task 6: Descoberta, ajuda e fechamento

**Files:** Modify `SchedulesPage.tsx`, `ScheduleWorkspace.tsx`, `help/topics.ts`, `docs/BUSINESS_RULES.md`, `DECISIONS.md`, `TASKS.md`, `PROGRESS.md`; Test `e2e/fluxo-completo.spec.ts`.

- [ ] **Step 1:** em `SchedulesPage`, "Gerar a primeira escala" vira "Criar a primeira escala". Texto sob a grade: "Clique em uma célula para editar, arraste para mover ou use o pincel. Um ponto escuro indica alteração ainda não salva."
- [ ] **Step 2:** e2e `'monta escala manual, salva, reabre e edita'`: Nova escala → Montar manualmente → pintar 5 dias de Ana → conferir `Horas` 42h00 e déficit → salvar rascunho → recarregar → os lançamentos persistem e o selo é "Montada manualmente".
- [ ] **Step 3:** ajuda: passos e FAQ "Como monto à mão?" e "Como movo alguém de dia?".
- [ ] **Step 4:** verificação final: `typecheck`, `lint`, `npm test`, `test:audit`, `test:db`, `test:e2e`, `test:visual`, `build` → todos PASS. Registrar em `PROGRESS.md`; commit.

## Fora deste plano

Copiar a semana anterior, ajuste de horário em lote, arrastar por toque no celular (a gaveta atende), mover entre lojas (já existe em Funcionários) e editar escala aprovada.
