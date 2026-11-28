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
