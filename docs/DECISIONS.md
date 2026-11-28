# Decisões
1. Supabase local via Docker em desenvolvimento; nuvem fica a cargo do usuário.
2. PDF via impressão do navegador (`@page` A4 paisagem); sem dependência de PDF.
3. Validação de regras roda em TS; a RPC de aprovação confia em `hard_violation_count` gravado (somente admin aprova). Limitação aceita no MVP.
4. Regras trabalhistas demonstrativas; nenhuma norma citada como vigente.
5. Referências externas (escalajusta, pavvoai, portaldocomercio) usadas só conceitualmente; sem cópia. Acesso não verificado.
6. Datas de calendário como string `YYYY-MM-DD`; minutos inteiros para durações.
7. Turnos limitados ao mesmo dia no MVP.
8. Windows: rodar vitest/playwright pelo PowerShell (cwd com 'D:' maiúsculo). No Git Bash (cwd '/d/...') o vitest carrega duas instâncias e falha com 'failed to find the current suite'.
