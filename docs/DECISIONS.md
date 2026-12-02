# Decisões
1. Supabase local via Docker em desenvolvimento; nuvem fica a cargo do usuário.
2. PDF via impressão do navegador (`@page` A4 paisagem); sem dependência de PDF.
3. Validação de regras roda em TS; a RPC de aprovação confia em `hard_violation_count` gravado (somente admin aprova). Limitação aceita no MVP.
4. Regras trabalhistas demonstrativas; nenhuma norma citada como vigente.
5. Referências externas (escalajusta, pavvoai, portaldocomercio) usadas só conceitualmente; sem cópia. Acesso não verificado.
6. Datas de calendário como string `YYYY-MM-DD`; minutos inteiros para durações.
7. Turnos limitados ao mesmo dia no MVP.
8. Windows: rodar vitest/playwright pelo PowerShell (cwd com 'D:' maiúsculo). No Git Bash (cwd '/d/...') o vitest carrega duas instâncias e falha com 'failed to find the current suite'.
9. UI com componentes próprios em Tailwind (sem a CLI do shadcn/ui): o prompt pede shadcn "quando necessário"; os componentes usados são poucos e simples.
10. Situação do funcionário no formulário: Ativo/Inativo. Férias e afastamento são ausências com data inicial e final (o status ferias/afastado existe no banco mas não é usado pelo app).
11. Escalas são geradas em semanas completas (segunda a domingo) para validar a transição entre semanas e meses; dias fora do período aparecem esmaecidos.
12. Aprovação só por RPC (trigger impede UPDATE direto para aprovada). O validated_at é zerado por qualquer edição de entradas.
13. Snapshot por entrada (nome, setor, função): transferências não alteram escalas aprovadas.
14. Chaves do Supabase local usadas nos testes são os valores públicos padrão da CLI; nunca chaves de produção.
15. Playwright reaproveita o servidor em http://localhost:5173 se ja houver um (no Windows um Vite orfao bloqueia um segundo).
16. Validacao servidor: aprovacao refaz inativo/ausencia/folga fixa/jornada/semana; descanso, consecutivos e domingos so no cliente.
17. **PDF real com `jsPDF` + `jspdf-autotable`** (texto vetorial selecionável, paginação, cabeçalho repetido), em vez de capturar a tela (`html2canvas`) ou usar o diálogo de impressão. Fonte padrão Helvetica cobre os acentos do português.
18. **Pré-visualização do PDF com `pdf.js`** (páginas em canvas): é o arquivo exato que será baixado e funciona em navegadores sem leitor de PDF embutido (celular). Carregado sob demanda, junto com `exceljs` e `jsPDF`, só ao abrir "Exportar".
19. **Imagem (PNG) desenhada direto no canvas** a partir do mesmo modelo do PDF, com planejamento de páginas puro e testado (`pngPlan.ts`); sem dependência adicional. 2400 px de largura, fundo branco, dividida por altura/semana para ficar legível no WhatsApp.
20. **Excel com `exceljs`**: congelamento, filtros, datas e horas reais, fórmulas com valor em cache e **formatação condicional nativa** (as cores acompanham a edição da célula). Aviso `npm audit` moderado em `uuid` (dependência do exceljs): o trecho afetado (`v3/v5/v6` com `buf`) não é usado pela biblioteca.
21. **Um único modelo de documento** (`domain/export/build.ts`) alimenta PDF, PNG, pré-visualização e texto; Excel usa os mesmos filtros (`filterDataset`). Isso garante consistência entre o que se vê e o que se baixa.
22. **Quebras de página em dois passes**: o autotable não sabe "manter grupo com a próxima linha" nem "manter tabela que cabe numa página"; o renderizador detecta os casos no layout medido e força a quebra (testes de regressão provam que falham sem a correção).
23. **Motor de escalas em Web Worker** (`engine.worker.ts`) para não congelar a tela.
24. **Tabela `holidays`** (global ou por loja) para destacar feriados; função `profile_names` devolve só o nome de quem criou/aprovou escalas visíveis (sem expor papel ou perfis alheios).
25. **Tokens de cor com variante `*-fg`** para texto: as cores de base do briefing não atingem 4,5:1 como texto pequeno.
26. Componentes de UI próprios sobre Tailwind (sem a CLI do shadcn/ui), documentados em `DESIGN_SYSTEM.md`.
27. **Revisão KISS/YAGNI (2026-11-28)**: sem mudança de requisito nem de funcionalidade.
    - Removido o modelo de impressão antigo (`domain/scheduling/documents.ts`: `buildPrintModel`, `buildWhatsAppSummary`), substituído pela exportação (`domain/export`). `cellLabel` e os rótulos de situação foram para `domain/scheduling/labels.ts` (fonte única: `STATUS_LABEL` e `statusUpper` para os documentos).
    - Um só formatador de data (`dm`/`dmy` em `domain/calculations/dates.ts`) no lugar de 12 cópias locais.
    - Edição da escala: `swapEntries` e `changedKeys` (puros, testados) e o hook `useEntryHistory` (desfazer) são usados pela tela de nova escala e pelo editor, que antes duplicavam essa lógica.
    - Consultas repetidas evitadas: o painel e o editor usam as lojas já carregadas por `useLookups`; `profileNames` centraliza a chamada `profile_names`. Escritas diretas no banco a partir das telas passaram para `services` (`sendToReview`, `setEmployeeStatus`).
    - Removido código sem uso: `Tabs`, `Tooltip`, `refreshProfile`, `revalidate`, `LoadedSchedule.names` (duplicava `snapshots`).
28. **Exclusão lógica (2026-11-28)**: turnos e escalas ganham `deleted_at` em vez de `DELETE`, para preservar histórico e auditoria. Turno excluído também é retirado da cobertura e dos cadastros de funcionários (`delete_shift`, com RLS de quem chama). Escala: `delete_schedule` (security definer, confere acesso à loja) aceita só rascunho, em revisão e cancelada; o guarda do banco bloqueia qualquer alteração em escala excluída. Listas filtram `deleted_at is null`; o cálculo de versão continua enxergando as excluídas (evita reutilizar número de versão).
29. **Ajuda contextual**: conteúdo único (`features/help/topics.ts`) alimenta o "Como preencher" de cada tela e a página `/ajuda` (busca, FAQ e glossário). Simulador reescrito em linguagem simples ("dias de trabalho" no lugar de "pessoa-dias", veredito, barra disponível x necessário e a conta passo a passo).
30. **Horário da loja no motor (2026-12-02)**: `storeHours` é opcional no contexto; só o fechamento e o dia fechado são verificados, como aviso (não é violação obrigatória). A cobertura mínima explícita vence o horário. Acabamento dos domingos limitado a 40 tentativas por setor e semana, aceito só se cobertura e dias trabalhados não piorarem. Os avisos do gerador passam a aparecer na tela (antes só os da validação).
31. **Usuários pelo app (2026-12-02)**: a Edge Function `create-user` confere a sessão e `is_admin()` antes de usar a chave secreta (só no servidor); perfil e lojas são gravados com a sessão do administrador e, se falharem, a criação é desfeita. A trigger `profiles_last_admin_guard` impede rebaixar ou desativar o último administrador ativo; a tela pede confirmação antes de mudar perfil ou situação.
32. **Escala manual (2026-12-02)**: `blankSchedule` devolve um `GenerationResult` com status `manual` e segue o fluxo existente (sem migration). Operações puras em `domain/scheduling/manual.ts`. Arrastar usa HTML5 nativo; o painel da célula é a alternativa por clique, teclado e toque. `changedKeys` passa a contar células retiradas.
33. **Horário de pico (2026-12-02)**: janela por setor em `store_peaks`, com `schedules.peaks_snapshot` imutável na aprovada. `computePeaks` é a fonte única para motor e validação; o oráculo da auditoria o recalcula por conta própria. Sem pico, o motor dá o mesmo resultado de antes.
