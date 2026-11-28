# Especificação funcional
Cada módulo: lista com busca e estados (carregando, erro, vazio), formulário validado com Zod (mensagens em português), inativação em vez de exclusão, confirmação em ações destrutivas.

- **Lojas**: nome, código, responsável, horário por dia, ativa, observações.
- **Funcionários**: nome, loja, setor, função, jornada semanal, regime, tipo de folga, turno padrão, situação; ausências com datas.
- **Turnos**: entrada/saída/intervalo, líquida calculada; apenas mesmo dia.
- **Cobertura**: grade dia × setor × turno, duplicar dia.
- **Simulador**: fórmulas da seção 14 do prompt mestre; é estimativa agregada.
- **Escalas**: assistente (seleção → conferência → cobertura → gerar → resultado), grade tipo planilha, edição com revalidação, aprovação com justificativa, versões, impressão/PDF/resumo.

Critérios de aceitação: ver TEST_PLAN.md.
