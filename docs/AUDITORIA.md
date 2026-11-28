# Auditoria — implementação x PRD / SPEC / BUSINESS_RULES

Data: 2026-11-28. Método: leitura do código contra os requisitos, testes que reproduzem cada defeito antes da correção (quando possível) e execução da bateria completa.

## Defeitos encontrados e corrigidos
| # | Severidade | Problema | Correção | Teste |
|---|---|---|---|---|
| 1 | Alta (segurança) | A aprovação confiava em dados gravados pelo próprio gestor (`hard_violation_count`, `rules_snapshot`): um snapshot dizendo "validada pelo RH" ou contagem 0 forjada passava. | `approve_schedule` agora confere cada regra do snapshot com `work_rules` (existe, ativa, validada, mesmos parâmetros) e refaz no servidor `schedule_hard_violations` (funcionário inativo, ausência, folga fixa, jornada diária/intervalo, dias e horas na semana). | DB: snapshot forjado; inativo; folga fixa; ausência; sobrecarga semanal |
| 2 | Alta (dados) | Cobertura, entradas da escala e acesso de usuários eram gravados com "apaga e depois insere": falha no meio perdia dados. | RPCs atômicas `replace_coverage`, `replace_schedule_entries`, `set_user_store_access`. Rascunho recém-criado é removido se as entradas falharem. | DB: payload inválido não apaga o existente |
| 3 | Alta (bug) | O motor lançava `TypeError` quando a vigência de uma regra terminava no meio do período. | Regra verificada em todas as semanas do intervalo → `config_invalida` com mensagem. | Unitário |
| 4 | Média (segurança) | Gestor podia mudar loja/período de uma escala; `handle_new_user` era chamável pelo cliente. | Trigger bloqueia mudança de loja/período/versão em qualquer status; função revogada. | DB |
| 5 | Média (bug) | Era possível sobrescrever um dia de férias/afastamento no editor e trocar o dia com quem estava de férias (movia as férias a outro funcionário). | Células de ausência não são editáveis nem trocáveis; mensagem orienta. | Inspeção (sem teste automatizado) |
| 6 | Média (bug) | "Hoje" era calculado em UTC: após 21h em Brasília a data virava o dia seguinte. | `todayInSaoPaulo()` (America/Sao_Paulo). | Unitário |
| 7 | Média (motor) | Rodízio de domingos sem olhar o domingo imediatamente anterior deixava déficit evitável; busca só por movimentos individuais. | Penalidade/ordem por domingo anterior + fase de movimentos em pares (limitada e determinística). Regras obrigatórias intactas. | Unitário (10 pessoas, 6 por dia, 4 semanas) |
| 8 | Média (teste) | TEST-029 não exercitava o limite de busca. | Cenário real: sem busca → `nao_encontrada_no_limite` (nunca "inviável"); com busca → viável. | Unitário |
| 9 | Baixa | Condição de corrida em `useAsync` (resposta antiga sobrescrevia a nova). | Só a chamada mais recente é aplicada. | — |
| 10 | Baixa | Flash de "perfil ausente" logo após o login. | `loading` só termina quando o perfil chega. | e2e (login) |
| 11 | Baixa (PRD) | Remover ausência sem confirmação. | `ConfirmDialog`. | — |
| 12 | Baixa (SPEC) | "Folga fixa/preferencial" sem dias marcados era aceita (regra sem efeito); mais de 2 folgas fixas no 5x2. | Validação Zod com mensagens em português. | e2e |
| 13 | Baixa (SPEC) | Faltava "visualizar jornada e escala" do funcionário. | Diálogo "Escala" na lista de funcionários. | e2e |
| 14 | Baixa | Cobertura apontando turno inativo dava mensagem confusa. | Mensagem específica. | Unitário |

## Verificado e sem defeito
- Impressão: a suspeita de `.print-only` ficar oculto na impressão foi descartada (o bloco `@media print` usa `!important`). O e2e agora emula a mídia `print` e confirma documento visível e interface oculta.
- RLS isola lojas, anônimo não lê nada, gestor não promove a si mesmo nem altera regras/setores; aprovação simultânea conflitante deixa passar só uma.
- Nenhuma `service_role` no código do front; `.env.local` ignorado pelo git.
- O histórico aprovado alimenta a escala seguinte (agora coberto por e2e).

## Divergências / lacunas que permanecem (não corrigidas)
1. **Restrições de horário** (campo livre no cadastro) **não são aplicadas** pelo motor; o recurso equivalente é "turnos permitidos".
2. **Validação parcial no servidor**: descanso entre jornadas, dias consecutivos e rodízio de domingos continuam checados só no cliente (o servidor refaz as demais violações obrigatórias). A aprovação é restrita a administradores.
3. **Motor heurístico**: 9 pessoas para 6 por dia (capacidade 45 contra necessidade 42) termina em `deficit_operacional`, embora a conta agregada não prove inviabilidade. O motor não garante achar toda solução.
4. **Motor roda na thread da página**: gerações longas (5 semanas, equipe apertada) podem travar a tela por alguns segundos; sem Web Worker.
5. **Sem controle otimista de concorrência**: dois usuários editando o mesmo rascunho: vale o último a salvar.
6. Regras trabalhistas continuam **demonstrativas e não validadas** (decisão jurídica fora do código).
7. Telas sem e2e próprio: painel (além da carga), configurações de setores/funções/usuários, transferência pela UI, recuperação de senha por e-mail, remoção de ausência.
8. Impressão: conteúdo e mídia `print` verificados por teste; a aparência final no papel/PDF não foi inspecionada visualmente.

---

# Auditoria profunda do motor 5x2 (2026-11-28)

## Método
- **Oráculo independente** (`src/domain/scheduling/audit/oracle.ts`): reimplementa do zero as regras obrigatórias (uma entrada por pessoa/dia, ausências, folga fixa, turno permitido, jornada diária, intervalo, dias e horas por semana, descanso entre jornadas com histórico, dias consecutivos com histórico, rodízio de domingos) e recalcula a cobertura. Não reutiliza o validador do motor.
- **160 cenários aleatórios** com semente fixa: 2–14 pessoas, 1–2 setores, 1–4 turnos (inclui turno 12h–21h para forçar o descanso de 11h), jornadas de 20h a 44h, folgas fixas, preferências, férias/afastamento/indisponibilidade cruzando semanas, inativos, histórico "pesado", regras variadas (descanso 11h/13h, domingo 1 a cada 2/3/4, máx. 5/6 dias seguidos, folgas consecutivas), 1 a 5 semanas.
- **Solução plantada** (80 normais + 80 difíceis, com folga fixa sáb+dom e domingo 1 a cada 2): constrói uma escala válida e define a cobertura a partir dela, então sabidamente existe solução.
- **Força bruta** (120 casos pequenos): enumera todas as escalas possíveis e compara a cobertura ótima com a do motor.
- **Perfil de CPU** do pior cenário.

## Defeitos encontrados e corrigidos
| # | Gravidade | Defeito | Correção | Teste |
|---|---|---|---|---|
| M1 | Alta (regra obrigatória) | Dias consecutivos: se o histórico já ultrapassava o limite (ex.: regra ficou mais rígida), trabalhar no 1º dia do novo período não era detectado (só alarmava em exatamente limite+1). 10 de 160 cenários geraram 7 dias seguidos. | Detecta `run > limite`, uma vez por sequência. | unitário + oráculo |
| M2 | Alta (qualidade) | Rodízio de domingos: a ordem do guloso fazia quem trabalhou o domingo anterior escolher primeiro e pegar o domingo descoberto de novo. Escala sabidamente viável (metade da equipe com folga fixa no fim de semana) saía com déficit. | Quem trabalhou menos domingos escolhe primeiro; quem trabalhou o anterior, por último. Agora viável sem busca local. | unitário |
| M3 | Alta (desempenho) | Pior caso de 18,8 s na thread da página. 45% do tempo em conversão de datas (`addDays` dentro de `find` por elemento), recálculo da cobertura da semana inteira a cada padrão e busca local insistindo em déficit inevitável. | Índice da véspera; pontuação exata por dia/turno; índice de falta por dia→turno; validação sob demanda na ordem da pontuação; cache de linhas de cobertura, histórico e datas; limite inferior do déficit (diário e semanal) para parar a busca; teto de passadas. Mesmo número de iterações. | auditoria (tempo) |
| M4 | Média (UX) | Geração travava a tela. | Motor roda em Web Worker (`runEngine`), com fallback síncrono. | e2e |

Resultado: soma dos 160 cenários de **157 s → 14 s**; pior caso **18,8 s → 1,6 s**.

## Resultado final da auditoria (`npm run test:audit`)
- Aleatórios: **0 violações** de regra obrigatória; déficit e status coerentes; saída determinística.
- Plantados: **80/80** e **80/80 (difíceis)** com cobertura total; nunca "inviável" quando existe solução.
- Força bruta: **120/120** com a cobertura ótima.

## Limites que permanecem
- Heurística: não garante o ótimo em instâncias grandes; nunca declara inviabilidade sem prova agregada. Quando para no teto de passadas com déficit acima do limite inferior comprovado, o status é `nao_encontrada_no_limite`.
- A força bruta cobre 1 semana, 1 turno, até 4 pessoas; os casos plantados cobrem o resto, mas não provam otimalidade.
- A família "plantados difíceis" foi criada depois da correção M2; quem detectou M2 foi o teste direcionado.
- Caches por identidade de array (`WeakMap`): quem chamar o validador mutando arrays no lugar teria resultado desatualizado. O app sempre cria arrays novos.
