/**
 * Conteúdo de ajuda (fonte única): alimenta o "Como preencher" de cada tela e a página /ajuda.
 * Linguagem simples, voltada a gestores de loja.
 */
export interface HelpTopic {
  id: string
  title: string
  /** frase curta: para que serve a tela */
  intro: string
  /** passo a passo de preenchimento */
  steps: string[]
  faq: { q: string; a: string }[]
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'comecar',
    title: 'Primeiros passos',
    intro: 'A ordem recomendada para gerar a primeira escala sem erros.',
    steps: [
      'Cadastre a loja e marque os dias e horários em que ela abre.',
      'Crie os turnos da loja (ex.: Abertura 07:00–16:24, Fechamento 12:36–22:00).',
      'Cadastre os funcionários, com setor, função e jornada semanal.',
      'Defina a cobertura mínima: quantas pessoas cada turno precisa em cada dia.',
      'Use o simulador para conferir se a equipe é suficiente.',
      'Em Escalas › Nova escala, gere, confira, ajuste e salve.',
    ],
    faq: [
      { q: 'Preciso preencher tudo antes de gerar?', a: 'Loja, ao menos um turno ativo, funcionários ativos e uma regra trabalhista vigente são obrigatórios. Sem cobertura mínima a escala é gerada, mas sem metas por turno.' },
      { q: 'O que significa 5x2?', a: 'Cada funcionário trabalha 5 dias e folga 2 por semana. O gerador distribui as folgas respeitando folgas fixas, domingos e a cobertura da loja.' },
    ],
  },
  {
    id: 'lojas',
    title: 'Lojas',
    intro: 'Unidades do grupo e os dias/horários em que funcionam.',
    steps: [
      'Informe o nome e um código curto (ex.: BANGU).',
      'Marque os dias em que a loja abre e o horário de abertura e fechamento.',
      'Dias fechados não recebem cobertura nem escalas de trabalho.',
      'Para mudar só o horário, use "Editar horário" no menu ⋯ da loja ou na página da loja. O botão "Copiar segunda para terça a sexta" agiliza o preenchimento.',
    ],
    faq: [
      { q: 'O que acontece com as escalas quando mudo o horário?', a: 'As próximas escalas e a revisão dos rascunhos passam a usar o novo horário: no dia fechado ninguém é escalado e a cobertura daquele dia é ignorada. Escalas aprovadas não mudam.' },
      { q: 'Quem pode alterar o horário?', a: 'Somente administradores. O gestor vê o horário na página da loja e pode pedir a alteração a um administrador.' },
      { q: 'Posso apagar uma loja?', a: 'Não: para preservar o histórico, a loja é inativada. Ela some dos filtros de nova escala, mas as escalas antigas continuam consultáveis.' },
    ],
  },
  {
    id: 'funcionarios',
    title: 'Funcionários',
    intro: 'Quem pode ser escalado em cada loja.',
    steps: [
      'Escolha a loja, o setor e a função do funcionário.',
      'Informe a jornada semanal contratual (ex.: 44 horas).',
      'Opcional: turno padrão, turnos permitidos, folgas fixas e folgas preferidas.',
      'Férias, afastamentos e indisponibilidades são lançados pelo menu de ações do funcionário.',
    ],
    faq: [
      { q: 'Folga fixa x folga preferida?', a: 'Folga fixa é obrigatória: o gerador nunca escala nesse dia. Folga preferida é um desejo: atendida quando a cobertura permite.' },
      { q: 'Se eu não marcar turnos permitidos?', a: 'O funcionário pode ser escalado em qualquer turno ativo da loja.' },
      { q: 'Transferi um funcionário. A escala antiga muda?', a: 'Não. Escalas aprovadas guardam nome, setor e função da época; a transferência vale a partir da data informada.' },
      { q: 'Como funciona o folguista?', a: 'O administrador marca, no cadastro, as lojas que a pessoa cobre, os dias fixos (se houver) e as funções extras (ex.: Balconista no Açougue). Nas lojas cobertas o gerador só usa os dias livres onde falta gente; dias fixos são sempre escalados. Na loja de origem a semana é completada depois. Nos dias em outra loja a escala mostra “Em outra loja”, e dias, horas, descanso e domingos são somados entre as lojas.' },
      { q: 'Em que ordem gero as escalas com folguista?', a: 'Primeiro as lojas cobertas, depois a loja de origem. Se a origem for gerada antes, os dias livres do folguista ficam reservados e aparece um aviso; gere as lojas cobertas e depois a origem de novo.' },
    ],
  },
  {
    id: 'turnos',
    title: 'Turnos',
    intro: 'Os horários de trabalho de cada loja, reutilizados nas escalas.',
    steps: [
      'Escolha a loja e dê um nome claro ao turno (ex.: Abertura, Intermediário, Fechamento).',
      'Informe entrada e saída no mesmo dia (o turno não pode atravessar a meia-noite).',
      'Informe o intervalo em minutos (ex.: 60). A jornada líquida é calculada sozinha.',
    ],
    faq: [
      { q: 'O que é jornada líquida?', a: 'É o tempo efetivamente trabalhado: saída − entrada − intervalo. Ex.: 07:00 às 16:24 com 60 min de intervalo = 8h24.' },
      { q: 'Inativar ou excluir?', a: 'Inativar tira o turno das próximas escalas, mas ele continua na lista e pode ser reativado. Excluir remove o turno da lista, da cobertura mínima e dos cadastros de funcionários; escalas já geradas continuam mostrando o turno.' },
      { q: 'Posso recriar um turno excluído?', a: 'Sim. Crie um turno novo com o mesmo nome; o excluído não volta.' },
    ],
  },
  {
    id: 'cobertura',
    title: 'Cobertura mínima',
    intro: 'Quantas pessoas cada turno precisa, por dia da semana e setor.',
    steps: [
      'Abra a loja em Lojas › Cobertura.',
      'Adicione um posto: setor, função (opcional) e turno.',
      'Preencha o mínimo de pessoas em cada dia. Use "copiar dia" para repetir valores.',
      'Salve. O gerador tenta atender a todos os mínimos.',
    ],
    faq: [
      { q: 'E se não houver gente suficiente?', a: 'A escala é gerada mesmo assim e mostra o déficit (postos sem cobertura). Para aprovar com déficit, o administrador informa uma justificativa.' },
      { q: 'Uma pessoa cobre dois postos?', a: 'Não. Cada funcionário tem uma única entrada por dia.' },
    ],
  },
  {
    id: 'escalas',
    title: 'Escalas',
    intro: 'Gerar, conferir, ajustar, aprovar e exportar.',
    steps: [
      'Nova escala: escolha a loja e o período (ou um atalho como "Próxima semana").',
      'Se precisar de mais gente em algum dia ou horário, use Dias e horários de pico antes de gerar.',
      'Confira os alertas e clique em GERAR ESCALA, ou em Montar manualmente para começar em branco.',
      'Clique em uma célula para trocar turno, folga ou ausência; o impacto aparece na hora. Arraste para mover ou use o pincel.',
      'Salve como rascunho. Depois valide e, se for administrador, aprove.',
      'Use Exportar para PDF, Excel, imagem ou texto para WhatsApp.',
    ],
    faq: [
      { q: 'Por que não consigo aprovar?', a: 'A aprovação exige: nenhuma violação obrigatória, regras trabalhistas validadas pelo RH, escala validada após a última edição e, se houver déficit, uma justificativa.' },
      { q: 'Como altero uma escala aprovada?', a: 'Use "Criar nova versão". Um rascunho é aberto a partir dela; a versão aprovada continua valendo até a nova ser aprovada.' },
      { q: 'Posso excluir uma escala?', a: 'Rascunhos, escalas em revisão e canceladas podem ser excluídos pelo menu de ações. Aprovadas e substituídas fazem parte do histórico e não podem ser excluídas.' },
      { q: 'Como peço mais gente no horário de pico?', a: 'Em Nova escala, clique em Adicionar pico e informe dia (toda semana ou uma data), setor, horário e pessoas. Conta quem está de turno o horário inteiro; o intervalo conta como presença. O que faltar aparece como pendência, sem quebrar folga nem jornada. Salvar na loja guarda para as próximas escalas.' },
      { q: 'Como monto a escala à mão?', a: 'Em Nova escala, escolha loja e período e clique em Montar manualmente. Todos começam de folga: escolha um turno no pincel e clique nos dias. O que violar uma regra fica em vermelho e impede a aprovação.' },
      { q: 'Como movo alguém de dia ou troco com um colega?', a: 'Arraste a célula para o outro dia ou colega: os dois trocam de lugar. Também dá para clicar na célula e usar Mover para outro dia ou Trocar este dia. Férias e afastamentos não se movem.' },
      { q: 'Como incluo ou retiro alguém de um rascunho?', a: 'Use Incluir funcionário no topo da escala salva. Para retirar, clique em qualquer dia da pessoa e em Retirar da escala.' },
      { q: 'O que é "pendência"?', a: 'Algo que impede a aprovação: validação pendente, violações de regra ou déficit de cobertura.' },
    ],
  },
  {
    id: 'simulador',
    title: 'Simulador 5x2',
    intro: 'Responde rápido: "minha equipe dá conta da loja?".',
    steps: [
      'Escolha uma loja para carregar a equipe e a cobertura cadastradas, ou preencha à mão.',
      'Informe quantas pessoas a loja precisa em cada dia (0 = loja fechada).',
      'Leia o resultado: se faltar gente, o simulador diz quantas contratações cobrem a falta.',
    ],
    faq: [
      { q: 'Como a conta é feita?', a: 'No 5x2 cada funcionário trabalha 5 dias por semana. Ex.: 8 pessoas × 5 dias = 40 dias de trabalho disponíveis. Se a loja precisa de 6 pessoas por dia nos 7 dias, são 42 dias de trabalho necessários: faltam 2, ou seja, 1 contratação.' },
      { q: 'O que é "dia de trabalho"?', a: 'Uma pessoa trabalhando um dia. Também chamado de pessoa-dia.' },
      { q: 'Se o simulador diz que sobra, a escala sempre fecha?', a: 'Não necessariamente. É uma estimativa da semana inteira: folgas fixas, férias, turnos e funções podem gerar falta em dias específicos. O gerador de escalas dá a resposta definitiva.' },
    ],
  },
  {
    id: 'configuracoes',
    title: 'Configurações',
    intro: 'Regras trabalhistas, setores, funções, feriados e usuários.',
    steps: [
      'Regras: confira os limites (horas, dias, descanso, domingos) com o RH e marque como validada.',
      'Setores e funções: mantenha a lista usada no cadastro de funcionários e na cobertura.',
      'Feriados: cadastre os nacionais (todas as lojas) ou os de uma loja específica.',
      'Usuários: crie pelo botão "Novo usuário" e defina quem é administrador e quais lojas cada gestor acessa.',
    ],
    faq: [
      { q: 'Por que a regra vem "não validada"?', a: 'Os valores iniciais são demonstrativos. Enquanto o RH não validar, as escalas podem ser geradas e salvas, mas não aprovadas oficialmente.' },
    ],
  },
]

export const helpTopic = (id: string) => HELP_TOPICS.find((t) => t.id === id)

/** Termos que aparecem nas telas. */
export const GLOSSARY: { term: string; meaning: string }[] = [
  { term: 'Jornada líquida', meaning: 'Tempo trabalhado no turno, descontado o intervalo.' },
  { term: 'Dia de trabalho (pessoa-dia)', meaning: 'Uma pessoa trabalhando um dia. 3 pessoas num sábado = 3 dias de trabalho.' },
  { term: 'Cobertura mínima', meaning: 'Quantidade mínima de pessoas por turno, dia e setor.' },
  { term: 'Déficit', meaning: 'Postos que ficaram sem gente suficiente na escala.' },
  { term: 'Violação obrigatória', meaning: 'Quebra de uma regra que não pode ser flexibilizada (ex.: trabalhar na folga fixa). Impede a aprovação.' },
  { term: 'Validação', meaning: 'Conferência da escala inteira pelas regras. Toda edição exige nova validação antes de aprovar.' },
  { term: 'Versão', meaning: 'Cada ajuste em escala aprovada gera uma nova versão; as anteriores ficam no histórico.' },
]
