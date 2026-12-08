# Regras de Negócio

## Aviso jurídico
Parâmetros trabalhistas são **configuráveis, com vigência** e iniciam como **demonstrativos, não validados pelo RH**. Escala baseada em regra não validada não pode ser aprovada. O app não garante conformidade jurídica.

## Perfil demonstrativo padrão (rh_validated = false)
44h/semana (2640 min), 10h/dia (600 min), 5 dias de trabalho + 2 folgas, máx. 6 dias consecutivos, intervalo mín. 60 min, descanso entre jornadas 11h (660 min), pelo menos 1 domingo de folga a cada 3 semanas.

## Turnos
Mesmo dia apenas (saída > entrada). Líquida = saída − entrada − intervalo, em minutos inteiros.

## Cobertura
Mínimo por loja × dia da semana × setor × (função opcional) × turno. Um funcionário não preenche postos simultâneos (uma entrada por dia).

## Horário de pico
Mínimo de pessoas de um setor de turno durante uma janela inteira (o intervalo conta como presença), recorrente por dia da semana ou em uma data; a data substitui o recorrente do mesmo setor. É meta: a falta entra no déficit e pede justificativa; nunca quebra folga, descanso ou jornada. A mesma pessoa pode atender pico e cobertura. A escala guarda o pico do momento em que foi gerada.

## Horário da loja e avisos
- O gerador não escolhe por conta própria turno que termina depois do fechamento. Se a **cobertura mínima** pedir o turno nesse dia, ele é usado, com aviso.
- **Dia em que a loja fecha nunca recebe trabalho.** Cobertura mínima e pico cadastrados nesse dia são ignorados (gerador, editor e validação) e a escala mostra o aviso `COBERTURA_DIA_FECHADO`. A tela de cobertura não aceita valores em dia fechado e, ao salvar, zera os que sobraram.
- Avisos (não bloqueiam): dia aberto sem cobertura, dia aberto sem ninguém escalado, turno além do horário e turno descartado pela regra (com o motivo).
- Sem cobertura cadastrada, o selo não diz "cobertura atendida". O gerador **não** inventa meta: para ter equipe num dia, cadastre a cobertura.

## Hard constraints
1. Funcionário ativo e sem ausência no dia (férias/afastamento/indisponibilidade).
2. Uma entrada por funcionário/dia.
3. Folgas fixas respeitadas.
4. Dias trabalhados por semana ≤ dias da regra (5).
5. Horas semanais ≤ min(jornada contratual, máximo da regra); sem hora extra.
6. Jornada diária ≤ máximo diário; intervalo ≥ mínimo.
7. Descanso entre jornadas ≥ mínimo (inclui histórico).
8. Dias consecutivos ≤ limite (inclui histórico).
9. Rodízio de domingos: ≥ 1 domingo de folga a cada N semanas.
10. Turno pertence à mesma loja e é permitido ao funcionário.

## Soft constraints (ordem de prioridade)
Cobertura → equilíbrio de folgas → equilíbrio de domingos (por setor: sem gente além do necessário, sem repetir a pessoa do domingo anterior e preferindo quem trabalhou menos domingos) → preferências individuais.

## Status do motor
`viavel`, `deficit_operacional`, `inviavel_comprovado` (só com prova agregada), `nao_encontrada_no_limite`, `config_invalida`.

## Escala manual e movimentação
Escala pode começar em branco (folga em todos os dias, ausências cadastradas mantidas) e segue a mesma validação e aprovação das geradas. Mover, trocar e pincel nunca alteram férias, afastamento ou indisponibilidade. Operações manuais podem criar conflito: ele aparece e bloqueia a aprovação. Em rascunho ou revisão, funcionários ativos da loja podem ser incluídos (se a regra deles fizer parte da escala) ou retirados (a última pessoa não sai).

## Folguista entre lojas
- O **administrador** marca, no cadastro, as lojas que a pessoa cobre, os **dias fixos** (por dia da semana: livre, a origem ou uma loja coberta) e as **funções extras** (pares setor + função, ex.: Açougue/Balconista), que valem em todas as lojas.
- A pessoa continua sendo da **loja de origem**. Cada loja gera a própria escala:
  - **dia fixo** é sempre escalado; se uma regra impedir, aparece o aviso `FOLGUISTA_FIXO` (nada é afrouxado);
  - **loja coberta**: dia livre só é usado onde falta gente (cobertura ou pico);
  - **origem**: completa a jornada só quando todas as lojas cobertas já têm escala na semana; antes disso, os dias livres ficam reservados (aviso `FOLGUISTA_RESERVADO`). Ordem sugerida: lojas cobertas primeiro, origem por último.
- Dias, horas, descanso entre jornadas, dias seguidos e domingos são **somados entre as lojas** (motor e validador). Nos dias em outra loja a escala mostra **"Em outra loja"** com o nome da loja.
- Em cada dia, um único posto: o gerador escolhe o par (setor + função) e o turno de maior falta, com desempate no par do cadastro. A célula mostra a função do dia; a pessoa continua no grupo do setor do cadastro. Posto fora dos pares da pessoa é violação `FUNCAO_NAO_HABILITADA`.

## Aprovação
Bloqueada com violação obrigatória, regra não validada pelo RH ou escala sem validação. Déficit operacional exige admin + justificativa. Escala aprovada é imutável; edição cria nova versão (rascunho); a anterior vira `substituida` na aprovação da nova. Sem duas aprovadas conflitantes: na mesma loja, mesmo funcionário e data; entre lojas (folguista), mesmo funcionário **trabalhando** na mesma data.

## Usuários
Só administrador ativo cria usuários e muda perfis. O sistema nunca fica sem administrador ativo: o último não pode ser rebaixado nem desativado.

## Histórico
Transferências e alterações contratuais não alteram escalas aprovadas.

## Exclusão
- **Turno**: exclusão lógica. Sai da lista, da cobertura mínima, do turno padrão e dos turnos permitidos dos funcionários; não volta a ser editado. Escalas já geradas continuam mostrando o turno. O nome pode ser reutilizado por um turno novo. Para pausar o uso sem excluir, inative.
- **Escala**: exclusão lógica de rascunho, em revisão ou cancelada. Aprovadas e substituídas são histórico e não podem ser excluídas (bloqueado no banco).
