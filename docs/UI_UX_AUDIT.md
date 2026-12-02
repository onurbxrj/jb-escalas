# Auditoria de UI/UX — JB Escalas

Data: 2026-11-28. Método: inspeção do código e capturas reais do app (`docs/screenshots/antes/`, 1440×900 e 390×844) rodando com dados do seed.

## Problemas encontrados

### Navegação e layout
| # | Problema | Impacto |
|---|---|---|
| N1 | Menu lateral fixo (240 px), não recolhe; em telas de 1366 px ocupa 18% da largura da escala. | Menos área útil na tela mais importante. |
| N2 | Cada página monta o próprio cabeçalho; não há padrão para título, descrição, ação principal e filtros. | Inconsistência entre telas. |
| N3 | Rótulo "Painel inicial" em vez de "Visão geral"; usuário e "Sair" ocupam a base do menu sem menu de usuário. | Menor clareza. |

### Painel
| # | Problema |
|---|---|
| P1 | Bloco de filtros (4 campos) é a primeira coisa na tela e domina o topo; os campos de data aparecem como `mm/dd/yyyy`. |
| P2 | Não há ações rápidas nem escalas recentes: o painel só informa, não conduz ao próximo passo. |
| P3 | Seis cartões de indicadores com o mesmo peso visual; "Cobertura por loja" repete informação. |

### Funcionários
| # | Problema |
|---|---|
| F1 | Cada linha tem 4 botões (Editar, Escala, Ausências, Transferir, Inativar) que quebram em várias linhas: a tabela fica com 2–3× a altura necessária. |
| F2 | Sem ordenação e sem paginação. Coluna "Turno" ausente. |
| F3 | Formulário é um bloco único longo; campos de turno dependem da loja mas aparecem vazios antes dela ser escolhida; validação só ao enviar. |
| F4 | "Folgas fixas", "preferência" e "turnos permitidos" ficam sempre expostos, embora sejam avançados. |

### Fluxo de geração
| # | Problema |
|---|---|
| G1 | 5 etapas, duas delas (Cobertura e Geração) quase vazias; o usuário clica "Continuar" três vezes antes de gerar. |
| G2 | Não sugere período nem loja; pede de novo dados já cadastrados. |
| G3 | Resultado não pode ser ajustado antes de salvar. |

### Tela de escalas (prioridade máxima)
| # | Problema |
|---|---|
| E1 | Barra com 7 botões do mesmo peso; "Aprovar" e "Cancelar escala" lado a lado com "Imprimir". |
| E2 | Sem filtro por setor/funcionário, sem seletor de loja/período na própria tela. |
| E3 | Linhas sem função; sem agrupamento por setor; sem recolher/expandir. |
| E4 | Cabeçalho e coluna de nomes não ficam fixos; sem destaque do dia atual; fim de semana só muda a cor do texto; feriados não são identificados. |
| E5 | Totais: só horas. Faltam dias trabalhados e folgas. |
| E6 | Cobertura é uma linha "5/5": não mostra déficit/excedente por setor nem explica o problema ("Faltam 2 no fechamento…"). |
| E7 | Edição em modal centralizado que cobre a grade; não mostra o impacto (horas, cobertura, conflitos); sem desfazer. |
| E8 | Sem modo compacto/detalhado; textos longos nas células. |
| E9 | Aviso de regra não validada é um parágrafo laranja solto. |

### Exportação
| # | Problema |
|---|---|
| X1 | "Exportar PDF" só abre o diálogo de impressão do navegador: não há PDF real, nem Excel, nem imagem. |
| X2 | Sem pré-visualização, sem escolha de modelo, papel, orientação, setor ou funcionários. |
| X3 | Documento simples: sem logotipo, rodapé com página/versão/status, repetição de cabeçalho, nem tratamento de equipes grandes. |
| X4 | "Copiar resumo" não segue o formato pedido (Segunda: 07h às 16h). |

### Design System e acessibilidade
| # | Problema |
|---|---|
| D1 | Cores soltas no código (`slate-*`, `green-100`, `red-800`…), sem tokens para sucesso/erro/alerta/informação, bordas e fundos. |
| D2 | Faltam componentes: Drawer, Toast, Tooltip, Skeleton, Alert, Checkbox, Dropdown, Paginação. Mensagens de sucesso/erro são parágrafos. |
| D3 | Carregamento é um "Carregando…" sem esqueleto (a tela pisca vazia). |
| D4 | Texto secundário `#64748B` sobre `#F1F5F9` fica abaixo de 4,5:1. |

### Problemas descobertos DURANTE o redesign (não estavam na auditoria inicial)
| # | Problema | Como foi achado | Correção |
|---|---|---|---|
| R1 | Pré-visualização do PDF em `<iframe>` ficava **em branco** (depende do leitor de PDF do navegador; não existe no celular). | Captura de tela | Páginas do PDF renderizadas em canvas (pdf.js): é o mesmo arquivo baixado. |
| R2 | Nome longo cortado no PDF ("Maria Aparecida dos Santos…"). | Inspeção visual do PDF rasterizado | Quebra do texto em até 3 linhas com altura reservada; teste de margens. |
| R3 | Rótulo de setor ("Peixaria") sozinho no fim de uma página, com as linhas na seguinte. | Inspeção visual | Segundo passe de layout força a quebra antes do grupo; teste de regressão (falha sem a correção). |
| R4 | Tabela semanal que cabia em uma página era partida entre duas. | Inspeção visual | Segundo passe move a tabela inteira para a página seguinte. |
| R5 | Terceira tabela do PDF desenhada sobre a segunda (suspeita) | Teste de sobreposição | Era o contador de página do hook; usa a página atual do jsPDF. |
| R6 | Erro "Folga fixa: marque ao menos um dia…" escondido dentro da seção recolhida; o usuário clicava em Salvar e nada parecia acontecer. | e2e | A seção abre sozinha quando há erro nela. |
| R7 | Mensagem técnica em inglês ao abrir escala de outra loja (`Cannot coerce the result to a single JSON object`). | e2e | `friendlyError` traduz. |
| R8 | Elemento `sr-only` absoluto escapava do contêiner com rolagem e **alargava a página no celular** (360 px). | Teste de responsividade | Contêineres de rolagem `relative`. |
| R9 | Contraste 4,38:1 no par laranja de selos/alertas. | axe | `warn-fg` `#9A3412`. |
| R10 | Nome acessível divergente do texto visível (menu do usuário, dias da grade, células, cobertura). | axe | Rótulos começam pelo texto visível. |
| R11 | Toast cobria o rodapé do painel de edição; botões do editor ocupavam 3 linhas no celular antes da grade. | Capturas | Toast no topo; botões só com ícone no celular; filtros recolhidos. |

## Melhorias executadas (resumo por item da auditoria)
| Item | Situação | Onde |
|---|---|---|
| N1–N3 | ✅ Menu recolhível (preferência salva), cabeçalho fino com menu do usuário, "Visão geral" | `components/layout/AppLayout.tsx` |
| P1–P3 | ✅ Cinco indicadores reais, ações rápidas, escalas recentes com responsável; filtro de loja só quando há mais de uma | `features/dashboard` |
| F1–F4 | ✅ Menu de ações por linha, ordenação, paginação, coluna Turno, formulário em 3 grupos com validação ao sair do campo e seção avançada recolhível | `features/employees` |
| G1–G3 | ✅ 3 etapas, loja/período sugeridos, equipe/turnos/cobertura/regras carregados sozinhos, conferência editável | `features/schedules/NewSchedulePage.tsx` |
| E1–E9 | ✅ Barra hierarquizada; filtros por setor/funcionário; função, grupos recolhíveis; cabeçalho e nomes fixos; hoje, sábado, domingo, feriado; totais de horas/dias/folgas; cobertura por dia e setor com detalhe e frases objetivas; painel lateral com consequências e desfazer; compacto/detalhado | `features/schedules/*` |
| X1–X4 | ✅ Módulo de exportação com pré-visualização, 5 modelos, PDF, Excel, imagem, impressão e WhatsApp | `features/exports`, `services/export`, `domain/export` |
| D1–D4 | ✅ Tokens, 20+ componentes, esqueletos, toasts; contraste corrigido | `index.css`, `components/ui` |

Evidências: capturas em `docs/screenshots/antes` e `docs/screenshots/depois`; exemplos reais de exportação em `docs/exemplos-exportacao`; relatórios do axe em `docs/screenshots/depois/axe.txt`.

## Revisão de 2026-12-02 (operação e celular)

### Problemas encontrados
| # | Problema |
|---|---|
| R1 | Celular: Nova escala e Exportar com conteúdo **cortado na lateral** (grade CSS sem `minmax(0,…)`); o teste de responsividade não pegava porque só media a página, não a área que rola. |
| R2 | Celular: a escala era a tabela inteira comprimida, com a coluna de nomes ocupando metade da tela. |
| R3 | Próximo passo escondido: Continuar e Salvar ficavam no fim da página; alterações não salvas só num aviso no topo. |
| R4 | Campos obrigatórios não marcados; botão Gerar desabilitado sem dizer por quê. |
| R5 | Detalhe da loja: datas em formato técnico (`2027-02-01`), situação em minúsculas, escalas **excluídas** listadas, sem indicação do que falta preparar. |
| R6 | Cobertura: salvar no fim da página, sem aviso ao sair com alterações, posto repetido ignorado em silêncio. |
| R7 | Lojas: botões Editar/Inativar soltos em cada linha (padrão diferente das demais listas); sem confirmação visual ao salvar loja ou turno. |
| R8 | Listas no celular cortavam colunas. |
| R9 | Ajuda "Como preencher" em bloco amarelo grande disputando atenção com a ação principal. |
| R10 | Jargão ("pessoa-dias", "capacidade × necessidade"). |
| R11 | Botões só com ícone no topo da escala no celular. |

### Corrigido
Todos os itens acima; detalhes em `DESIGN_SYSTEM.md` (Padrões de operação). O teste de responsividade agora mede também a área de conteúdo e cobre Lojas, Turnos e o assistente.