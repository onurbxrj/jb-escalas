# Design System — JB Escalas

Fonte única dos tokens: `src/index.css` (bloco `@theme`). Componentes: `src/components/ui/`. Regra: telas e componentes **só** usam tokens; não há cores, tamanhos ou sombras soltas no código.

## Princípios
Simplicidade, interface autoexplicativa, poucos cliques, hierarquia clara, informação nunca só por cor, português simples. O amarelo é reservado a **ações primárias e identidade**.

## Cores
| Token | Valor | Uso |
|---|---|---|
| `ink` | `#171717` | menu lateral, cabeçalho dos documentos, texto sobre amarelo |
| `brand` / `brand-hover` / `brand-soft` | `#FACC15` / `#EAB308` / `#FEF9C3` | botão primário, item ativo, destaque de domingo, grupos |
| `surface` | `#F8FAFC` | fundo principal |
| `surface-2` | `#F1F5F9` | fundo secundário, folgas |
| `line` / `line-strong` | `#E2E8F0` / `#CBD5E1` | bordas |
| `fg` | `#0F172A` | texto principal |
| `muted` / `muted-strong` | `#64748B` / `#475569` | texto secundário (≥ 4,5:1 sobre branco) / sobre `surface-2` |
| `success` `danger` `warn` `info` | `#16A34A` `#DC2626` `#D97706` `#2563EB` | preenchimentos e ícones |
| `*-soft` | tons claros | fundos de alerta, selo e célula |
| `*-fg` | `#15803D` `#B91C1C` `#9A3412` `#1D4ED8` | **texto** acessível sobre `*-soft` e branco |
| `leave-soft` / `leave-fg` | `#EDE9FE` / `#6D28D9` | afastamento |
| `shift-1` … `shift-4` | `#EAB308` `#171717` `#0D9488` `#94A3B8` | faixa lateral da célula, por ordem de entrada do turno (nunca o único sinal: o horário está escrito) |

Por que existem as variantes `*-fg`: as cores de base do enunciado (ex.: `#16A34A`, `#D97706`) não atingem 4,5:1 como **texto** pequeno. A base fica para preenchimento/ícone; o texto usa `*-fg`. O axe confirmou 0 violações de contraste.

### Situações da escala
| Situação | Cor | Texto (sempre presente) |
|---|---|---|
| Trabalho | cartão branco + faixa `shift-N` | horário `07:00–16:24` |
| Folga | sem fundo, texto `muted-strong` | `Folga` |
| Férias | `info-soft` | `Férias` |
| Afastamento | `leave-soft` | `Afast.` / `Afastamento` |
| Indisponível / déficit | `warn-soft` | `Indisp.` / `Déficit N` |
| Conflito | `danger-soft` + borda + ícone ⚠ | texto da célula + mensagem no `aria-label` |

## Tipografia
Inter (pacote `@fontsource-variable/inter`, local, sem CDN). Escala: `text-display` 44 (só a chamada do login), `text-title` 24/32 (título de página), `text-heading` 18/28 (componente), `text-body` 14/20 (texto e tabelas), `text-caption` 12/16 (legendas). Números: classe `.num` (`tabular-nums`).

## Espaçamento
Escala de 4 px do Tailwind, usando apenas: `1`=4, `2`=8, `3`=12, `4`=16, `6`=24, `8`=32, `12`=48 px (ex.: `gap-2`, `p-4`, `mb-6`).

## Forma
`rounded-control` 8 px (botões, campos), `rounded-card` 12 px (cartões), `shadow-card` (sutil), `shadow-overlay` (menus, painéis, diálogos). Sem gradientes nem glassmorphism. Movimento curto e só de entrada (tokens `animate-fade-up`, `animate-fade-in`, `animate-cell-in`): troca de página, login (painel e desenho da escala em diagonal) e cartões da Visão geral em cascata; cartões de ação sobem 2 px ao passar o mouse. Tudo some com `prefers-reduced-motion`. As animações usam `backwards` para não deixar `transform` aplicado (que quebraria elementos fixos dentro da página).

## Componentes (`@/components/ui`)
| Componente | Observações de uso |
|---|---|
| `Button` (`primary`, `secondary`, `danger`, `ghost`; `sm`/`md`; `loading`) | Um primário por área. Altura ≥ 40 px (44 px no celular). |
| `IconButton` | `label` obrigatório (nome acessível + tooltip nativo). |
| `Input`, `Select`, `Textarea`, `Checkbox` | `aria-invalid` ligado pelo `Field`. |
| `Field` | Rótulo + dica/erro; liga `htmlFor`, `aria-invalid` e `aria-describedby` automaticamente. Erro em `role="alert"`. |
| `Card`, `Badge` (`neutral ok warn danger info purple brand`; `dot`) | `dot` mostra um ponto na cor do tom: use na situação (ativo, rascunho, aprovada). |
| `PageHeader` (`icon`) | Ícone da seção em bloco escuro com acento amarelo; mesmo ícone do menu lateral. |
| `PageHelp` (`features/help`) | "Como preencher esta tela": passo a passo recolhível e dúvidas frequentes. Conteúdo único em `features/help/topics.ts`, também usado na página `/ajuda`. |
| `Alert` (`info success warn danger`) | `danger` usa `role="alert"`. |
| `Segmented` | Estado por `aria-pressed`. |
| `Modal`, `ConfirmDialog` | `<dialog>` nativo: foco preso, Esc fecha. `wide="xl"` para pré-visualizações. |
| `Drawer` | Painel lateral **não bloqueante** (a grade continua visível); Esc fecha; foco volta ao elemento de origem. |
| `Menu` | Ações de linha e menu do usuário; setas, Enter, Esc. `triggerLabel={null}` usa o texto visível como nome. |
| `ToastProvider` / `useToast()` | Feedback de sucesso/erro; região `aria-live`. |
| `Skeleton`, `TableSkeleton`, `CardsSkeleton` | Substituem "Carregando…". |
| `EmptyState`, `ErrorBox`, `PageHeader` | Estados vazio, erro e cabeçalho padrão. |
| `Pagination`, `tableCls` | Tabelas: cabeçalho `surface`, linhas com borda discreta; contêiner `relative overflow-x-auto`. |

## Layout
Menu lateral escuro, recolhível (preferência salva), com ícones Lucide e indicador de página ativa; cabeçalho fino com a seção atual e o **menu do usuário**; no celular, o menu abre como painel. Cada página usa `PageHeader` (título, descrição, ações).

### Login
Formulário à esquerda; à direita, painel `ink` com a chamada e o desenho da escala 5x2 (cinco dias cheios, dois de folga, girando), decorativo (`aria-hidden`). No celular, só o formulário.

## Acessibilidade (WCAG 2.2 AA)
- Foco visível (`outline` azul 2 px) em todo elemento interativo.
- Nome acessível **começa pelo texto visível** (critério 2.5.3): botões de dia, células da grade, matriz de cobertura, menu do usuário.
- Contraste verificado pelo axe em 15 telas/estados (`npm run test:visual`).
- Tabelas com `<th scope>`; grade navegável por teclado; informação crítica nunca só por cor.
- Alvos de toque ≥ 40 px no celular.

## Documentos exportados
Fundo branco: marca JB, empresa em versalete, título grande e selo de situação; filete fino com traço amarelo; linha de informações com divisórias. Tabelas com cabeçalho preto (domingo em amarelo), só linhas horizontais, horário em negrito e folga em segundo plano; cor de fundo só para férias, afastamento, indisponível e conflito. Seções e setores com barra amarela à esquerda. PDF e PNG seguem o mesmo desenho. Rodapé com legenda, data de emissão, versão, status, aprovador e "Página x de y". Escala não aprovada recebe selo e marca d'água com o status. Legível em preto e branco (texto + fundo suave).

## Padrões de operação (2026-12-02)
- **Campo obrigatório**: `Field required` mostra `*` (só visual, via CSS) e liga `aria-required`. Formulários longos avisam "Campos com * são obrigatórios".
- **`ActionBar`**: barra presa ao rodapé da área de conteúdo com o próximo passo (Continuar, Salvar agora, Salvar cobertura) e o estado de salvamento.
- **`ModalActions`**: Cancelar/Salvar sempre visíveis no rodapé de formulários longos dentro de `Modal`.
- **Listas no celular**: `tableCls.cards` (classe `table-cards`) transforma cada linha em bloco; células usam `data-label` e a de ações `data-actions`.
- **Escala no celular**: leitura **por dia** (`DayList`): seletor de dias, quem trabalha primeiro (por horário), quem está fora depois, conflitos escritos na linha; a tabela continua disponível em "Tabela".
- **Ajuda contextual** discreta (linha branca recolhível) para não competir com a ação principal.
- **Menu agrupado**: Operação (Visão geral, Escalas), Cadastros (Lojas, Turnos, Funcionários — ordem de preparação), Apoio.