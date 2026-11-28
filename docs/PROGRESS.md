# Progresso

## Estado: MVP funcional em ambiente local. NÃO pronto para produção (ver pendências).

## Concluído
- Docs SDD, CLAUDE.md, README.
- Domínio (TS puro, TDD): horário/jornada líquida, simulador 5x2, datas, **validador único**, **motor determinístico**, documentos de impressão e resumo WhatsApp.
- Banco: 4 migrations (schema, RLS, RPCs `approve_schedule`/`create_revision`/`transfer_employee`, dados de referência), seed de desenvolvimento.
- App: login/recuperação/redefinição de senha, rotas protegidas, lojas (horário por dia), setores/funções, funcionários (ausências, transferência, inativação), turnos, cobertura (duplicar dia), simulador, assistente de geração em 5 etapas, grade semanal/mensal, edição manual com revalidação imediata, troca de dia entre funcionários, aprovação, nova versão, histórico, impressão A4 paisagem, copiar resumo, painel, configurações (regras, setores, funções, usuários).

## Auditoria
Ver `docs/AUDITORIA.md`: auditoria geral (14 defeitos corrigidos, incluindo 2 de gravidade alta em segurança/dados e 1 crash do motor) e auditoria profunda do motor (4 defeitos corrigidos: dias consecutivos herdados do histórico, ordem do rodízio de domingos, desempenho e geração fora da thread da página). Lacunas remanescentes listadas no mesmo arquivo.

## Verificações executadas (2026-11-28, após a auditoria)
| Comando | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| `npm run lint` (oxlint) | 0 erros; avisos de regras do React Compiler (não impeditivos) |
| `npm test` | 73/73 |
| `npm run test:audit` (motor: 160 aleatórios, 160 plantados, 120 força bruta) | 5/5 |
| `npm run test:db` (Supabase local) | 17/17 |
| `npm run test:e2e` (Playwright, Chromium) | 8/8 |
| `npm run build` | OK (aviso: bundle de ~740 kB, sem code-splitting) |

## Cobertura dos cenários TEST-xxx
Unitários: 003–015, 021–023, 025, 026–029 (e 016, 024 no validador). Banco: 001, 002, 017, 018, 019, 020, 030, 031, 032, 033. E2E: fluxo completo de aprovação, bloqueio por regra não validada, isolamento do gestor, simulador, celular.
Observações: TEST-029 usa um cenário real (9 pessoas, 5 por dia): sem busca devolve `nao_encontrada_no_limite`, com busca resolve. TEST-031 usa o cliente autenticado do gestor (consulta direta à API), que é o caminho real de ataque no navegador.

## Limitações reais
- **Regras trabalhistas demonstrativas**, não validadas: a aprovação oficial fica bloqueada até o RH validar. Nada aqui é parecer jurídico.
- **Motor heurístico**: guloso por semana + busca local limitada, determinístico. Não garante solução ótima nem encontra toda solução existente; por isso nunca afirma inviabilidade sem prova agregada. A rotação de domingos usa heurística de ordem (quem trabalhou mais domingos escolhe antes); cenários com margens muito apertadas podem terminar em `deficit_operacional`/`nao_encontrada_no_limite` mesmo existindo solução.
- **Validação parcial no servidor**: a aprovação confere o snapshot de regras com o cadastro e refaz no servidor as violações de funcionário inativo, ausência, folga fixa, jornada e dias/horas semanais. Descanso entre jornadas, dias consecutivos e rodízio de domingos seguem só no cliente.
- Férias/afastamento são registrados como ausências com datas; o status do funcionário no formulário é Ativo/Inativo.
- PDF = diálogo de impressão do navegador ("Salvar como PDF"). O DOM do documento é testado; a pré-visualização visual de impressão **não** foi verificada manualmente.
- Telas sem teste e2e próprio: painel (só carga), configurações de setores/funções/usuários, ausências, transferência pela UI (a transferência foi testada no banco), recuperação de senha (envio de e-mail).
- Usuários são criados pelo painel do Supabase; não há tela de convite.
- Referências externas (escalajusta, pavvoai, portaldocomercio) **não foram consultadas** nesta sessão; os requisitos vieram do prompt mestre.
- Sem deploy; Supabase em nuvem não configurado.

## Próxima tarefa sugerida
Validar regras com o RH; configurar o Supabase em nuvem; revisar visualmente a impressão; teste de uso com um gestor real em Bangu; code-splitting.
