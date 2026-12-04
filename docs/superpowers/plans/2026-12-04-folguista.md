# Folguista entre lojas — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um funcionário **folguista** cobre as folgas de outras lojas. O administrador marca quais lojas ele cobre e, se quiser, dias fixos em cada uma. O gerador usa o folguista onde falta gente e completa a semana dele na loja de origem, sem nunca passar dos limites somados entre as lojas.

**Architecture:** O folguista continua tendo uma **loja de origem** (`employees.store_id`) e ganha:
- a lista de **lojas que cobre**;
- um **padrão semanal opcional**: para cada dia da semana, "livre" ou uma loja fixa.

Cada loja continua gerando a própria escala. A semana do folguista é decidida por regras determinísticas:
1. **Dias fixos** valem como compromisso.
2. **Nas lojas cobertas**, os dias livres só são usados se reduzem falta de cobertura (ou de pico).
3. **Na origem**, os dias livres que sobraram completam a jornada.

O trabalho já lançado em outra loja entra na conta da semana (`external`), igual no motor e no validador. Nos dias em que está em outra loja, o folguista aparece como **"Em outra loja"**.

**Tech Stack:** o do projeto; migration 11; nenhuma biblioteca nova.

**Spec:** pedido de 2026-12-04: "funcionário seria folguista, iria cobrir algumas folgas nas lojas". Escolhas:
- **dias fixos e automático juntos**;
- dias que sobram são **completados na loja de origem**;
- **só administrador** configura;
- o folguista cobre **funções além da dele** (ex.: **Peixeiro e Balconista**), valendo **em todas as lojas que cobre**.

## Decisões

1. **Só o administrador** configura o folguista (lojas cobertas e dias fixos).
2. **Quem vê:** o gestor de uma loja coberta vê nome, setor, função e jornada do folguista, mas não telefone nem observações. Escala, só a da própria loja.
3. **Dias fixos** são compromisso: o gerador escala o folguista naquela loja nesse dia, mesmo sem falta de gente. Se a regra impedir (ex.: 6º dia seguido), aparece como conflito; nada é afrouxado.
4. **Dias livres numa loja coberta:** só são usados onde a escala ficaria com falta. Sem falta, ficam livres para outra loja.
5. **Completar na origem:** só acontece quando **todas** as lojas cobertas já têm escala na semana (aprovada ou rascunho). Antes disso, os dias livres ficam **reservados** e a origem avisa: "VK ainda não tem escala na semana de 07/12: 2 dias do folguista ficaram reservados. Gere a VK e depois gere esta loja de novo." Por isso a ordem sugerida é **lojas cobertas primeiro, origem por último**, e o app mostra essa ordem.
6. **Duas lojas cobertas sem dia fixo:** quem gera primeiro usa os dias livres de que precisa; a próxima vê o que sobrou. O app mostra isso ("Folguista: 2 dias usados na JB; 3 livres").
7. **Turnos:** em cada loja, o folguista usa os turnos daquela loja. O turno padrão vale só na origem.
8. **Funções que cobre:** além do setor e da função do cadastro, o folguista tem uma lista de **pares setor + função** (ex.: Peixaria/Peixeiro, Peixaria/Balconista, Açougue/Balconista). O par é necessário porque a cobertura é cadastrada por setor, e "Balconista" não tem setor fixo. A lista vale em todas as lojas cobertas e na origem.
   - Em cada dia ele ocupa **um** posto, em **um** dos pares, nunca dois.
   - O gerador escolhe o par que reduz mais a falta daquele dia (depois turno, depois o par do cadastro).
   - A entrada da escala grava o setor e a função usados no dia (`schedule_entries.department_id`/`job_role_id`). A grade mostra a função quando difere do cadastro (ex.: "Balconista"), e os documentos agrupam a pessoa pelo setor do dia.
9. **Escalas antigas:** mudar lojas cobertas ou dias fixos não altera escalas salvas; o app lista as que cruzam semanas futuras e sugere gerar de novo.

## Global Constraints

- Iguais às dos planos anteriores: português, design system, domínio puro com TDD, `test:audit` ao mexer no motor, nunca afrouxar regra obrigatória sem avisar, escala aprovada imutável.
- Somando todas as lojas, o folguista nunca trabalha duas vezes no mesmo dia nem passa de `workDays`, da jornada semanal, do descanso entre jornadas, dos dias seguidos ou do rodízio de domingos.
- A aprovação já recusa a mesma pessoa no mesmo dia em duas escalas aprovadas (`approve_schedule`); isso continua sendo a última barreira.

## Review Focus

1. A folga do funcionário fixo da JB cai na terça: o folguista sem dia fixo deve ser escalado na JB na terça, e só nela.
2. Dia fixo na VK e falta na JB no mesmo dia: vale o fixo; a JB fica com a falta, com mensagem dizendo que o folguista está fixo na VK.
3. A origem é gerada antes da VK: os dias livres ficam reservados, com o aviso. Gerando a VK e depois a origem de novo, a semana completa 5 dias.
4. Fechamento às 20:45 numa loja e abertura às 07:00 em outra no dia seguinte: o gerador não faz; o validador acusa `DESCANSO`.
5. Folguista cadastrado como Peixaria/Peixeiro, com Açougue/Balconista na lista: falta de "Açougue, qualquer função" na VK é coberta por ele como Balconista; falta de "Açougue/Açougueiro" **não** é, porque esse par não está na lista.
6. Folguista de férias: "Férias" nas lojas onde aparece, e nenhuma loja conta com ele.

---

### Task 1: Dados e permissões

**Files:** Create `supabase/migrations/20260101000011_floaters.sql`; Modify `src/types/database.ts`, `src/services/db.ts`, `src/services/mappers.ts`; Test `src/tests/database.db.test.ts`.

**Interfaces:**
- Produces:
  - `employee_cover_stores (employee_id, store_id)`, sem a loja de origem;
  - `employee_fixed_days (employee_id, weekday 0–6, store_id)`, único por `(employee_id, weekday)`, e `store_id` precisa ser a origem ou uma loja coberta (trigger);
  - RPC `set_floater(p_employee, p_stores uuid[], p_fixed jsonb)`, só admin e atômica;
  - políticas:
    - ler cobertura e dias fixos se tem acesso à origem ou à loja;
    - `employees_select_cover`: o gestor de loja coberta lê o funcionário;
  - `entries_guard`: inserir entrada aceita funcionário da loja da escala **ou** que a cobre;
  - `schedule_entries.kind` aceita `'outra_loja'`.
- [ ] Testes de banco que falham:
  1. Gestor não configura folguista.
  2. Dia fixo numa loja não coberta é recusado.
  3. Gestor só da loja coberta lê o folguista, e deixa de ler quando a loja sai da lista.
  4. Inserir o folguista na escala de loja coberta é aceito; em loja não coberta, recusado.
- [ ] Migration, `gen types`, mappers e serviços `getFloater(employeeId)`, `setFloater(...)`, `listFloaters(storeId)`.
- [ ] `test:db` PASS; commit.

### Task 2: Situação "Em outra loja"

**Files:** `src/domain/scheduling/types.ts`, `labels.ts`, `src/domain/export/build.ts`, `whatsapp.ts`, `src/services/export/xlsx.ts`, `pdf.ts`, `png.ts`, `src/features/schedules/ScheduleGrid.tsx`, `DayList.tsx`, `CellDrawer.tsx`, `src/index.css`, e testes.

- [ ] Testes que falham:
  - o motor não escala e não conta como folga nesses dias;
  - o validador acusa `AUSENCIA` se alguém lançar trabalho;
  - PDF, Excel e WhatsApp mostram "Em outra loja", com legenda.
- [ ] `EntryKind`/`AbsenceKind` com `'outra_loja'`, rótulo "Em outra loja", tokens `--color-away-soft`/`--color-away-fg`. A célula mostra o nome da loja (ex.: "VK") na linha de baixo, pela observação da entrada. A gaveta não oferece essa opção, porque ela vem do cadastro do folguista.
- [ ] `npm test`, `test:audit` PASS; commit.

### Task 3: Conta da semana entre lojas

**Files:** `src/domain/scheduling/types.ts`, `engine.ts`, `src/domain/validation/validateSchedule.ts`, `audit/oracle.ts`, `audit/scenarios.ts`, `audit/engine.audit.test.ts`, `engine.test.ts`, `validateSchedule.test.ts`.

**Interfaces:**
- Produces: `ScheduleContext.external?: Entry[]`: trabalho do folguista lançado em **outras** lojas no intervalo. Só leitura; nunca é salvo nesta escala.
- [ ] Testes que falham (inclui o Review Focus 4):
  - 3 dias em outra loja: aqui, no máximo 2 dias e as horas que sobram;
  - descanso e dias seguidos atravessam lojas;
  - sem `external`, o resultado é idêntico ao de hoje.
- [ ] O validador mistura `external` no mapa por data de `validateEmployee`, sem validar nem cobrir com ele. No motor, dias com `external` ficam indisponíveis, os dias e minutos são descontados do limite da semana, e o `prev` do descanso considera `external`.
- [ ] Oráculo independente com `external`; `test:audit` com os mesmos números nos cenários antigos; commit.

### Task 4: Regras do folguista no motor

**Files:** `src/domain/scheduling/types.ts`, `engine.ts`, `audit/*`, `engine.test.ts`.

**Interfaces:**
- Produces: `Employee.floater?: { here: 'origem' | 'coberta'; fixedHere: number[]; fixedElsewhere: number[]; completeHere: boolean }`, por loja gerada:
  - `fixedHere`: dias da semana fixos nesta loja;
  - `fixedElsewhere`: dias fixos em outra loja (indisponíveis aqui, viram "Em outra loja");
  - `completeHere`: só na origem, `true` quando todas as cobertas já têm escala na semana.
- [ ] Testes que falham (inclui o Review Focus 1, 2 e 3):
  - em loja coberta, sem falta de gente, o folguista não trabalha em dia livre;
  - com falta na terça, trabalha só na terça;
  - dia fixo é escalado mesmo sem falta;
  - na origem com `completeHere`, completa até 5 dias e a jornada; sem `completeHere`, trabalha só nos fixos da origem e gera o aviso `FOLGUISTA_RESERVADO` com quantos dias ficaram reservados.
- [ ] No motor:
  - os padrões do folguista **sempre incluem** `fixedHere` e nunca `fixedElsewhere`;
  - em loja coberta, a escolha deixa de ser "mais dias primeiro" e passa a pontuar cada dia livre trabalhado sem reduzir falta (custo maior que preferência, menor que falta);
  - na origem com `completeHere`, vale a regra normal de mais dias.
  - Nada disso muda o tratamento dos demais funcionários.
- [ ] Oráculo: o folguista nunca trabalha dia livre em loja coberta quando a falta do dia já é zero sem ele; fixos sempre presentes, salvo conflito declarado. `test:audit` PASS; commit.

### Task 4b: Funções que o folguista cobre

**Files:** migration 11 (mesma da Task 1), `src/domain/scheduling/types.ts`, `engine.ts`, `src/domain/validation/validateSchedule.ts`, `src/domain/validation/peaks.ts`, `audit/*`, `src/services/mappers.ts`, `src/services/schedules.ts`, `src/features/schedules/ScheduleGrid.tsx`, `DayList.tsx`, `src/domain/export/build.ts`, e testes.

**Interfaces:**
- Produces:
  - tabela `employee_extra_roles (employee_id, department_id, job_role_id)`, gravada por `set_floater` (`p_roles jsonb`); a função precisa ser do setor ou sem setor (como Balconista);
  - `Employee.roles?: { departmentId: string; jobRoleId: string }[]`: pares extras; o do cadastro vale sempre;
  - `Entry.departmentId?` e `Entry.jobRoleId?`: posto do dia, quando diferente do cadastro;
  - `computeCoverage` e `computePeaks` usam o posto do dia se houver, senão o cadastro.
- [ ] Testes que falham (inclui o Review Focus 5):
  - o folguista cobre "Açougue, qualquer função" como Balconista;
  - não cobre "Açougue/Açougueiro";
  - nunca ocupa dois postos no mesmo dia;
  - funcionário sem lista extra continua idêntico;
  - o validador aceita a entrada com o posto do dia e acusa o novo código `FUNCAO_NAO_HABILITADA` se o posto do dia não estiver entre os pares da pessoa (edição manual).
- [ ] Motor: em `buildWeek`, para cada dia escolhe o par e o turno de maior falta (desempate: o par do cadastro). `needIndex` passa a considerar todos os pares. Oráculo recalcula a cobertura com o posto do dia; `test:audit` com os mesmos números nos cenários antigos.
- [ ] Salvar grava o posto do dia na entrada; carregar lê de volta. A gaveta da célula ganha "Função no dia" (só para quem tem pares extras).
- [ ] Commit.

### Task 5: Carregar, gerar e salvar com folguista

**Files:** `src/services/schedules.ts`, `src/features/schedules/NewSchedulePage.tsx`, `ScheduleEditorPage.tsx`; Test `src/tests/database.db.test.ts`.

- [ ] `buildGenerationInput(store, período)`:
  - entram os funcionários da loja e os folguistas que a cobrem, montando `floater` por semana;
  - `external`: trabalho dos folguistas nas outras lojas (aprovada; senão o rascunho mais novo, mesma regra de `scheduleForWeek`);
  - `completeHere`: se todas as cobertas têm escala na semana;
  - dias do folguista em outra loja viram ausência `outra_loja`, com o nome da loja na observação.
- [ ] `loadSchedule`: o mesmo, para validar na edição.
- [ ] Assistente, antes de gerar: "Folguistas: Wagner (origem JB; fixo ter na VK; cobre VK)". Mostra também a **ordem sugerida** ("Gere a VK antes desta loja") quando a origem é gerada antes das cobertas.
- [ ] Teste de banco: salvar a escala da loja coberta grava o folguista só nos dias usados.
- [ ] Commit.

### Task 6: Cadastro do folguista

**Files:** Create `src/features/employees/FloaterFields.tsx`; Modify `EmployeeForm.tsx`, `EmployeesPage.tsx`, `StoreDetailPage.tsx`, `help/topics.ts`.

- [ ] No formulário do funcionário (só admin), seção **"Folguista"**:
  - "Cobre folgas em outras lojas" (sim/não);
  - lojas que cobre (marcar);
  - **funções que cobre**: lista de pares setor + função (adicionar/remover), além da do cadastro;
  - **dias fixos**: uma linha por dia da semana, com "Livre", a origem ou uma das lojas cobertas.
  - Avisos: dias fixos em mais de 5 dias, ou nenhum dia livre.
- [ ] Lista de funcionários: selo "Folguista"; nas lojas cobertas, a pessoa aparece com "Da JB" e sem as ações de edição (só admin).
- [ ] Detalhe da loja: bloco "Folguistas que cobrem esta loja" e "Folguistas desta loja".
- [ ] Ajuda: FAQ "Como funciona o folguista?" e a ordem de gerar.
- [ ] `test:visual` PASS; commit.

### Task 7: Fluxo completo, documentação e publicação

**Files:** `e2e/fluxo-completo.spec.ts`, `docs/BUSINESS_RULES.md`, `DECISIONS.md`, `DATABASE.md`, `TASKS.md`, `PROGRESS.md`.

- [ ] e2e:
  1. Admin marca um folguista da loja A cobrindo a B, com terça fixa na B e Balconista como função extra.
  2. Gerar B: o folguista aparece na terça e nos dias com falta, inclusive de Balconista, e a célula mostra a função do dia.
  3. Gerar A: completa a semana e mostra "Em outra loja" nos dias da B.
  4. Aprovar A e B sem conflito.
  5. Gerar A antes de B mostra o aviso de dias reservados.
- [ ] Verificação completa (`typecheck`, `lint`, `test`, `test:audit`, `test:db`, `test:e2e`, `test:visual`, `build`).
- [ ] Publicar: migration 11 na nuvem **antes** do código (com sua confirmação), PR e merge.

## Fora deste plano

Gerar todas as lojas de uma vez (otimização conjunta), empréstimo eventual de qualquer funcionário, folguista sem loja de origem, horas por loja para a folha de pagamento e corrigir a data da transferência definitiva.
