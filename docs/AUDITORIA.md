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
