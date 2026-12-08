# Progresso

## Estado: MVP funcional em ambiente local, com redesign de UI/UX e exportação profissional. NÃO pronto para produção (ver pendências).

## Concluído
- Docs SDD, CLAUDE.md, README.
- Domínio (TS puro, TDD): horário/jornada líquida, simulador 5x2, datas, **validador único**, **motor determinístico** (em Web Worker), insights de edição e cobertura, **modelo de documento de exportação**.
- Banco: 6 migrations (schema, RLS, RPCs de aprovação/versão/transferência, dados de referência, hardening, feriados e nomes de responsáveis), seed de desenvolvimento.
- App: login/recuperação, lojas, setores/funções, funcionários (ausências, transferência, inativação), turnos, cobertura, simulador, assistente de **3 etapas**, **grade de escala profissional** (semanal/mensal, compacto/detalhado, grupos por setor, filtros), **painel lateral de edição com consequências e desfazer**, cobertura operacional por dia/setor, aprovação, versões, histórico, **exportação (PDF, Excel, PNG, impressão, WhatsApp) com pré-visualização**, painel (visão geral), configurações (regras, feriados, setores, funções, usuários).

## Redesign de UI/UX e exportação
- `docs/UI_UX_AUDIT.md`: problemas encontrados (inclui 11 descobertos durante o redesign) e o que foi feito.
- `docs/DESIGN_SYSTEM.md`: tokens, componentes, acessibilidade.
- `docs/screenshots/antes` e `docs/screenshots/depois`: capturas (desktop e celular); `docs/screenshots/depois/axe.txt`: relatório do axe.
- `docs/exemplos-exportacao/`: 13 arquivos reais exportados pelo próprio app (rascunho e aprovada).

## Auditorias anteriores
`docs/AUDITORIA.md`: auditoria geral (14 defeitos corrigidos) e auditoria profunda do motor (4 corrigidos).

## Verificações executadas (2026-11-28, estado final)
| Comando | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| `npm run lint` (oxlint) | código de saída 0; 21 avisos de regras do React Compiler (não impeditivos) |
| `npm test` | 147/147 (12 arquivos: motor, validador, exportação, PDF, Excel, PNG, insights) |
| `npm run test:db` (Supabase local) | 20/20 |
| `npm run test:e2e` (Playwright, Chromium) | 11/11 |
| `npm run test:visual` (capturas, axe, 7 larguras, exemplos) | 13/13; axe: **0 violações em 15 telas/estados** |
| `npm run test:audit` (motor) | 5/5 na última execução (o motor não foi alterado no redesign; não foi reexecutado) |
| `npm run build` | OK |

## Cobertura dos cenários TEST-xxx
Unitários: 003–015, 021–023, 025, 026–029 (e 016, 024 no validador). Banco: 001, 002, 017, 018, 019, 020, 030, 031, 032, 033. E2E: fluxo completo de aprovação, bloqueio por regra não validada, isolamento do gestor (inclui tentativa de abrir/exportar escala de outra loja), simulador, celular, exportações com leitura dos arquivos baixados.

## Revisão KISS/YAGNI (2026-11-28)
Código morto e duplicações removidos sem alterar requisitos (detalhes em `DECISIONS.md` nº 27). Verificado: typecheck, lint, `npm test`, `test:audit`, `test:db`, `test:e2e`, `test:visual` e `build` passando.

## Exclusão, ajuda e acabamento (2026-11-28)
Exclusão lógica de turnos e escalas (migration 7, testes de banco e e2e), página de Ajuda com FAQ e glossário, "Como preencher" nas telas de cadastro, simulador mais claro e acabamento visual (ícones de seção, selos com ponto, tabelas com destaque de linha, menus de ação por linha). Verificado: typecheck, lint, `npm test`, `test:db`, `test:e2e`, `test:visual` e `build`.
> Os testes de banco e e2e supõem banco recém-semeado: rode `npx supabase db reset` antes (o teste de `profile_names` e o fluxo de aprovação dependem disso).

## Estabilidade da exportação (2026-12-02)
A prévia do PDF recarregava a cada render e deixava workers abertos (102 vivos após 50 trocas de modelo); sob carga, a tela parecia vazia. Corrigido com callback estável e cancelamento antes de abrir o documento; o e2e agora confere que só resta 1 worker. Porta local padrão dos testes, do `.env.example` e do cliente passou de 54321 para 56321. Verificado: typecheck, lint, `npm test`, `test:db`, `test:e2e`, `test:visual` e `build`.

## Avisos do gerador e rodízio de domingos (2026-12-02)
Turno descartado, horário da loja, dia sem cobertura/equipe, selo sem cobertura e domingos divididos por setor (caso VK como teste de regressão). Verificado: typecheck, lint, `npm test` (156), `test:audit` (5), `test:e2e` (12), `test:visual` (13) e `build`.

## Usuários pelo app (2026-12-02)
Botão "Novo usuário" (Edge Function `create-user`), confirmação ao mudar perfil e proteção do último administrador (migration 8). Verificado: typecheck, lint, `npm test` (156), `test:db` (28), `test:e2e` (13), `test:visual` (13) e `build`.
> `test:db` e `test:e2e` precisam de `npx supabase functions serve` rodando (PowerShell; no Git Bash o CLI 3.4.0 falha ao montar o container).

## Escala manual (2026-12-02)
Montar manualmente, mover por painel ou arrastar, pincel de turnos, incluir e retirar funcionário em rascunho; a opção "Registrar também no cadastro" passa a funcionar no assistente. Verificado: typecheck, lint, `npm test` (172), `test:audit` (5), `test:db` (29), `test:e2e` (14), `test:visual` (13) e `build`.

## Horários de pico (2026-12-02)
Cadastro antes de gerar, motor, validação, grade, diagnóstico e relatório gerencial (migration 9). Verificado: typecheck, lint, `npm test` (193), `test:audit` (7, incluindo 57/57 casos plantados com pico), `test:db` (32), `test:e2e` (15), `test:visual` (13) e `build`.
> Aplicar a migration 9 na nuvem **antes** de publicar esta versão: sem ela, Nova escala não carrega.

## Revisão visual: escalas, documentos e login (2026-12-02)
Login com painel da marca, grade com faixa de cor por turno e resumo, lista de escalas, PDF e PNG redesenhados, ícone da aba. Verificado: typecheck, lint, `npm test` (193), `test:e2e` (15), `test:visual` (13, axe sem violações) e `build`; PDF semanal, mensal, individual, detalhado e gerencial conferidos na prévia.

## Revisão de operação e celular (2026-12-02)
Escala por dia no celular, barras de ação fixas, campos obrigatórios marcados, preparação da loja passo a passo, listas em blocos no celular, menu agrupado (detalhes em `UI_UX_AUDIT.md`). Verificado: typecheck, lint, `npm test` (193), `test:e2e` (16), `test:visual` (13; axe sem violações; 7 larguras, incluindo a área de conteúdo) e `build`.

## Visão geral e movimento (2026-12-02)
Visão geral com saudação, semana atual e próxima de cada loja (com Gerar/Abrir e quem trabalha hoje) e cartões em cascata; leve animação de entrada no login e na troca de página, desligada por "reduzir movimento" (os testes rodam assim). Verificado: typecheck, lint, `npm test` (195), `test:e2e` (16), `test:visual` (13, axe sem violações) e `build`.

## Meu perfil (2026-12-02)
Menu do usuário → Meu perfil: trocar o próprio nome (função `update_my_profile`, migration 10, que não altera perfil nem situação) e a senha (Auth). E-mail só leitura. Verificado: typecheck, lint, `npm test` (195), `test:db` (35), `test:e2e` (17), `test:visual` (13) e `build`.

## Folguista entre lojas (2026-12-04)
Folguista com loja de origem, lojas cobertas, dias fixos e funções extras (só admin). Cada loja gera a sua escala somando o trabalho das outras lojas; "Em outra loja" na grade e nos documentos; função do dia na célula; assistente mostra os folguistas e a ordem de geração; detalhe da loja lista quem cobre. Verificado: typecheck, lint, `npm test` (230), `test:audit` (9, com cenários de trabalho em outra loja e de folguistas), `test:db` (40), `test:e2e` (18) e `test:visual` (13) e `build`.

## Editar horário de funcionamento (2026-12-08)
"Editar horário" no menu ⋯ da lista de lojas e no cartão de horário da página da loja (só administrador; o gestor só vê, como já previa a RLS). Modal com os 7 dias, "Copiar segunda para terça a sexta", dia fechado sem campos de hora, fechamento depois da abertura e ao menos um dia aberto; aviso de que próximas escalas e a revisão de rascunhos usam o novo horário e aprovadas não mudam. Mesmo editor dentro de "Nova loja"/"Editar loja" (`src/features/stores/StoreHours.tsx`, regras em `hours.ts`). Verificado: typecheck, lint, `npm test` (239), `test:db` (40), `test:e2e` (20) e `test:visual` (13).

## Limitações reais
- **Regras trabalhistas demonstrativas**, não validadas: a aprovação oficial fica bloqueada até o RH validar. Nada aqui é parecer jurídico.
- **Motor heurístico**: não garante o ótimo; nunca afirma inviabilidade sem prova agregada (ver `docs/AUDITORIA.md`).
- **Validação parcial no servidor**: descanso entre jornadas, dias consecutivos e rodízio de domingos seguem só no cliente. Entre lojas (folguista), o servidor só barra trabalho no mesmo dia em duas escalas aprovadas; a soma da semana entre lojas é conferida no cliente.
- **Logotipo**: não há arquivo de logo da empresa; os documentos usam uma marca "JB" desenhada (opção "Incluir logotipo" liga/desliga). Faltam receber o logotipo real.
- **Impressão em papel**: o PDF foi inspecionado visualmente (rasterizado) e a mídia de impressão do navegador testada, mas o resultado físico em papel/impressora não foi conferido.
- **Imagem (PNG)**: a pré-visualização e o arquivo foram verificados (assinatura PNG, 2400 px, conteúdo); a legibilidade no WhatsApp real (compressão do aplicativo) não foi testada em celular.
- **Ordenação** da lista de funcionários é por seletor, não por clique no cabeçalho da coluna.
- Telas sem e2e próprio: feriados, ausências/transferência pela UI, recuperação de senha por e-mail.
- O pacote principal tem ~830 kB (as bibliotecas de PDF/Excel/pdf.js ficam em arquivos separados, carregados só ao abrir "Exportar").
- Referências externas (escalajusta, pavvoai, portaldocomercio) **não foram consultadas**; as 4 imagens de referência enviadas orientaram o visual.
- Sem deploy; Supabase em nuvem não configurado.

## Próxima tarefa sugerida
Enviar o logotipo da empresa; validar regras com o RH; configurar o Supabase em nuvem; testar uma impressão em papel e o envio de uma imagem no WhatsApp com um gestor real.
