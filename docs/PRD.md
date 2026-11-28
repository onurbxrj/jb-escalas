# PRD — JB Escalas

## Objetivo
App web interno do Grupo JB Pescados (Peixaria JB de Bangu, Peixaria Águas Claras, Peixaria & Açougue VK, Central Administrativa; novas unidades configuráveis) para cadastrar equipes e gerar escalas 5x2 sem comprometer o funcionamento das lojas.

## Problema
Escalas montadas à mão em planilhas: folgas mal distribuídas, domingos sem rodízio, lojas descobertas e nenhuma forma de saber se falta gente.

## Usuários
- **Administrador**: todas as lojas, regras, aprovação.
- **Gestor de loja**: só lojas autorizadas; cadastra funcionários, gera e edita rascunhos.

## Escopo do MVP
Login; lojas (horário por dia); setores/funções; funcionários (férias, afastamento, indisponibilidade, transferência); turnos; cobertura mínima; simulador 5x2; motor determinístico de geração; edição manual com revalidação; aprovação com versões e histórico; impressão A4 paisagem / PDF / resumo WhatsApp; painel.

## Requisitos não funcionais
Português; responsivo (foco desktop na geração); RLS no banco; sem chaves administrativas no navegador; TypeScript estrito; motor puro e testável; fuso America/Sao_Paulo; durações em minutos inteiros.

## Fora do escopo
Ponto eletrônico, folha, banco de horas, app nativo, IA, integrações (Alterdata, WhatsApp API), solicitação de folga pelo funcionário, previsão de vendas, SaaS/cobrança, horas extras automáticas, turnos que cruzam a meia-noite.

## Critérios de sucesso
Fluxo completo: login → cadastros → cobertura → simulação → gerar → editar → validar → aprovar → histórico → exportar → recarregar sem perder dados. Regras trabalhistas demonstrativas bloqueiam aprovação até validação do RH.
