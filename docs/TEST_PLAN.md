# Plano de testes
- Unitários (Vitest, domínio): TEST-003..015, 021..023, 026..029.
- Validação/aprovação: 016, 017, 024, 030.
- Banco/RLS (contra Supabase local): 001, 002, 018, 019, 020, 031, 032, 033.
- UI/impressão: 025 + e2e Playwright do fluxo completo.

Critério de aprovação: `npm run typecheck && npm run lint && npm run test && npm run build` verdes; e2e verde antes da entrega.

## Execução
Unitários: `npm test` (59). Banco/RLS: `npm run test:db` (11, exige Supabase local). E2E: `npm run test:e2e` (7). Resultados em docs/PROGRESS.md.

## Redesign de UI/UX e exportação
- **Modelo de documento** (`src/domain/export/*.test.ts`): cinco modelos, meses de 28/29/30/31 dias, filtros, feriados, rascunho x aprovada, WhatsApp, paginação de imagem.
- **PDF** (`src/services/export/pdf.test.ts`): equipes de 5/15/30/50; A4/A3 e retrato/paisagem; nada fora das margens; cabeçalho repetido; fonte ≥ 6,5 pt; sem sobreposição; sem grupo órfão; tabela que cabe não é partida; PDF real (sem imagem) com marca d'água só em não aprovadas.
- **Excel** (`xlsx.test.ts`): abas, congelamento, filtros, datas/horas reais, fórmulas, cores condicionais, totais iguais aos dados filtrados; mês de 31 dias e 50 pessoas.
- **Insights** (`insights.test.ts`): impacto da edição (horas, folgas, cobertura, conflitos novos/resolvidos) e resumo de cobertura.
- **E2E** (`e2e/`): fluxo completo com o assistente de 3 passos, painel lateral, desfazer, aprovação, **download e leitura dos arquivos PDF/Excel/PNG e do texto do WhatsApp**, permissões do gestor, filtros, menu por teclado, menu recolhível.
- **Visual** (`npm run test:visual`, `e2e-visual/`): capturas; **axe WCAG 2.2 AA em 15 telas/estados**; 7 larguras (360 a 1920 px) sem rolagem horizontal da página; coluna de nomes fixa; alvos de toque; exemplos reais de exportação.
