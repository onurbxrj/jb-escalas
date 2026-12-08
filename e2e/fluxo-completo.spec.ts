import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import * as fs from 'node:fs'
import { loginAs, must } from '../src/tests/dbHelpers'

const rand = Math.random().toString(36).slice(2, 7).toUpperCase()
const STORE = `Loja E2E ${rand}`
let approvedScheduleUrl = ''

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo1234')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
}

/** Assistente de 3 passos: configurar → gerar e conferir → finalizar (salvar como rascunho). */
async function generateAndSave(page: Page, start: string, end: string) {
  await page.goto('/escalas/nova')
  await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
  await page.getByLabel('Data inicial').fill(start)
  await page.getByLabel('Data final').fill(end)
  await expect(page.getByText('Configuração carregada')).toBeVisible()
  await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
  await expect(page.getByText('Viável — cobertura atendida')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
  await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
}

test.describe.serial('JB Escalas — fluxo completo', () => {
  test('rotas protegidas redirecionam para o login', async ({ page }) => {
    await page.goto('/funcionarios')
    await expect(page).toHaveURL(/\/login/)
  })

  test('login com senha errada mostra erro em português', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('E-mail').fill('admin@demo.local')
    await page.getByLabel('Senha').fill('errada')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos')
  })

  test('cadastra loja, turno, funcionários e cobertura', async ({ page }) => {
    await login(page, 'admin@demo.local')

    // loja
    await page.getByRole('link', { name: 'Lojas' }).click()
    await page.getByRole('button', { name: 'Nova loja' }).click()
    await page.getByRole('button', { name: 'Salvar loja' }).click()
    await expect(page.getByText('Informe o nome da loja.')).toBeVisible()
    await page.getByLabel('Nome da loja').fill(STORE)
    await page.getByLabel('Código interno').fill(`E2E${rand}`)
    await page.getByRole('button', { name: 'Salvar loja' }).click()
    await expect(page.getByRole('link', { name: STORE })).toBeVisible()

    // turno (jornada líquida calculada)
    await page.getByRole('link', { name: 'Turnos' }).click()
    await page.getByRole('button', { name: 'Novo turno' }).click()
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
    await page.getByLabel('Nome do turno').fill('Abertura')
    await page.getByLabel('Entrada').fill('07:00')
    await page.getByLabel('Saída').fill('16:24')
    await expect(page.getByTestId('net-preview')).toHaveText('8h24')
    await page.getByRole('button', { name: 'Salvar turno' }).click()
    await expect(page.getByRole('cell', { name: 'Abertura' }).first()).toBeVisible()

    // funcionário pela interface (formulário em 3 grupos, validação junto ao campo)
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await page.getByRole('button', { name: 'Novo funcionário' }).click()
    await expect(page.getByText('Informações básicas')).toBeVisible()
    await expect(page.getByText('Jornada de trabalho')).toBeVisible()
    await expect(page.getByText('Configurações adicionais')).toBeVisible()
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByText('Informe o nome completo.')).toBeVisible()
    await page.getByLabel('Nome completo').fill(`Ana E2E ${rand}`)
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
    await page.getByLabel('Setor', { exact: true }).selectOption({ label: 'Peixaria' })
    await page.getByLabel('Função', { exact: true }).selectOption({ label: 'Peixeiro' })
    await page.getByLabel('Turno padrão', { exact: true }).selectOption({ index: 1 })
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByRole('button', { name: `Ana E2E ${rand}`, exact: true })).toBeVisible()

    // demais funcionários por API (a UI de cadastro já foi exercitada acima)
    const admin = await loginAs('admin@demo.local')
    const store = must(await admin.from('stores').select('id').eq('name', STORE).single(), 'loja') as { id: string }
    const shift = must(await admin.from('shifts').select('id').eq('store_id', store.id).single(), 'turno') as { id: string }
    const dept = must(await admin.from('departments').select('id').eq('name', 'Peixaria').single(), 'setor') as { id: string }
    const role = must(await admin.from('job_roles').select('id').eq('name', 'Peixeiro').single(), 'função') as { id: string }
    must(
      await admin.from('employees').insert(
        Array.from({ length: 6 }, (_, i) => ({ store_id: store.id, full_name: `Func E2E ${rand} ${i + 1}`, department_id: dept.id, job_role_id: role.id, weekly_minutes: 2640, default_shift_id: shift.id })),
      ).select('id'),
      'funcionários',
    )

    // cobertura mínima
    await page.getByRole('link', { name: 'Lojas' }).click()
    await page.getByRole('link', { name: STORE }).click()
    await page.getByRole('link', { name: 'Cobertura mínima' }).click()
    await page.getByLabel('Setor', { exact: true }).selectOption({ label: 'Peixaria' })
    await page.getByLabel('Turno', { exact: true }).selectOption({ label: 'Abertura' })
    await page.getByRole('button', { name: 'Adicionar' }).click()
    await page.getByLabel('Peixaria Abertura Segunda').fill('2')
    for (const to of ['1', '2', '3', '4', '5', '6']) {
      await page.getByLabel('Copiar de').selectOption('0')
      await page.getByLabel('Para', { exact: true }).selectOption(to)
      await page.getByRole('button', { name: 'Duplicar' }).click()
    }
    await page.getByRole('button', { name: 'Salvar cobertura' }).click()
    await expect(page.getByText('Cobertura salva.')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Peixaria Abertura Domingo')).toHaveValue('2')
  })

  test('gera, edita pelo painel lateral, vê o impacto, desfaz, bloqueia aprovação até o RH validar e aprova', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await generateAndSave(page, '2026-12-07', '2026-12-13')

    // grade: agrupada por setor, com função, totais e cobertura
    await expect(page.getByRole('button', { name: /Peixaria/ }).first()).toBeVisible()
    await expect(page.getByText('Cobertura operacional')).toBeVisible()
    await expect(page.getByText('Todos os postos estão cobertos no período exibido.')).toBeVisible()

    // clica numa folga: abre o painel lateral com as consequências, sem cobrir a grade
    await page.getByRole('button', { name: new RegExp(`Ana E2E ${rand}, \\w+ \\d\\d/12: Folga`) }).first().click()
    const drawer = page.getByRole('dialog', { name: new RegExp(`Ana E2E ${rand}`) })
    await expect(drawer).toBeVisible()
    await drawer.getByRole('button', { name: 'Trabalho', exact: true }).click()
    await expect(drawer.getByText('Esta alteração cria conflitos')).toBeVisible() // 6º dia + horas acima da jornada
    await expect(drawer.getByText(/trabalha 6 dias/)).toBeVisible()
    await drawer.getByRole('button', { name: 'Aplicar alteração' }).click()

    // conflito destacado na grade e aprovação bloqueada por alteração não salva
    await expect(page.getByText('Violações obrigatórias')).toBeVisible()
    await expect(page.getByText(/alteração\(ões\) não salva\(s\)/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Aprovar' })).toBeDisabled()

    // desfazer resolve o conflito
    await page.getByRole('button', { name: 'Desfazer última alteração' }).click()
    await expect(page.getByText('Violações obrigatórias')).toBeHidden()
    await expect(page.getByText(/alteração\(ões\) não salva\(s\)/)).toBeHidden()

    await page.getByRole('button', { name: 'Validar' }).click()
    await expect(page.getByText('Validação concluída')).toBeVisible()

    // regra demonstrativa não validada: aprovação oficial bloqueada
    await page.getByRole('button', { name: 'Aprovar' }).click()
    await expect(page.getByText(/regras trabalhistas não validadas pelo RH/).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Aprovar escala' })).toBeDisabled()
    await page.keyboard.press('Escape')

    // RH valida a regra em Configurações
    await page.getByRole('link', { name: 'Configurações' }).click()
    await page.getByRole('button', { name: 'Editar' }).first().click()
    await page.getByLabel('Validado pelo RH').check()
    await page.getByRole('button', { name: 'Salvar regra' }).click()
    await expect(page.getByText('Validada', { exact: true })).toBeVisible()

    // nova geração captura a regra validada; aprova e confere persistência
    await generateAndSave(page, '2026-12-14', '2026-12-20')
    await page.getByRole('button', { name: 'Validar' }).click()
    await expect(page.getByText('Validação concluída')).toBeVisible()
    await page.getByRole('button', { name: 'Aprovar' }).click()
    await page.getByRole('button', { name: 'Aprovar escala' }).click()
    await expect(page.getByText('Escala aprovada', { exact: true }).first()).toBeVisible()
    await page.reload()
    await expect(page.getByText('Aprovada', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Criar nova versão' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Salvar rascunho' })).toHaveCount(0)
    // aprovada: as células não abrem edição
    await expect(page.getByRole('button', { name: new RegExp(`Ana E2E ${rand}, \\w+ \\d\\d/12`) })).toHaveCount(0)
    approvedScheduleUrl = page.url()

    // a escala APROVADA vira histórico da seguinte: não há aviso de histórico ausente
    await generateAndSave(page, '2026-12-21', '2026-12-27')
    await expect(page.getByText(/Não há escala anterior no histórico/)).toHaveCount(0)

    // restaura a regra demonstrativa como não validada (estado honesto do ambiente local)
    const admin = await loginAs('admin@demo.local')
    must(await admin.from('work_rules').update({ rh_validated: false }).eq('is_default', true).select('id'), 'restaurar regra')
  })

  test('exporta PDF, Excel, imagem e texto do WhatsApp — arquivos reais, com o conteúdo da escala', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await login(page, 'admin@demo.local')
    await page.goto(approvedScheduleUrl)
    await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
    await page.getByRole('button', { name: 'Exportar' }).click()
    const preview = page.getByTestId('export-preview')
    await expect(preview.locator('canvas').first()).toBeVisible()
    await expect(page.getByText(/\d+ páginas?\s·\sA4 paisagem/)).toBeVisible()
    // aprovada: sem aviso de rascunho
    await expect(page.getByText(/ainda não está aprovada/)).toHaveCount(0)

    // PDF
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar PDF' }).click()])
    const pdfBytes = fs.readFileSync((await pdf.path()) as string)
    expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.suggestedFilename()).toMatch(/^escala-.*-semanal-2026-12-14_2026-12-20\.pdf$/)
    expect(pdfBytes.length).toBeGreaterThan(8_000)

    // Excel
    await page.getByRole('button', { name: 'Excel', exact: true }).click()
    await expect(page.getByText(/Abas do arquivo: Escala/)).toBeVisible()
    const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar Excel' }).click()])
    const buf = fs.readFileSync((await xlsx.path()) as string)
    expect(buf.subarray(0, 2).toString()).toBe('PK') // zip (xlsx)
    const mod = (await import('exceljs')) as unknown as { default?: typeof import('exceljs'); Workbook?: typeof import('exceljs').Workbook }
    const wb = new ((mod.default?.Workbook ?? mod.Workbook) as typeof import('exceljs').Workbook)()
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Escala', 'Detalhado', 'Resumo', 'Cobertura'])
    const names = Array.from({ length: 7 }, (_, i) => wb.getWorksheet('Escala')!.getRow(6 + i).getCell(1).value)
    expect(names.filter((n) => String(n).includes(rand)).length).toBe(7) // Ana + 6 funcionários da loja de teste

    // Imagem (PNG): assinatura PNG e largura de alta resolução
    await page.getByRole('button', { name: 'Imagem', exact: true }).click()
    await expect(page.getByTestId('png-preview').first()).toBeVisible()
    const [png] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar imagem' }).click()])
    const img = fs.readFileSync((await png.path()) as string)
    expect(img.subarray(1, 4).toString()).toBe('PNG')
    expect(img.readUInt32BE(16)).toBe(2400) // largura (px) do cabeçalho IHDR
    expect(png.suggestedFilename()).toMatch(/\.png$/)

    // WhatsApp: texto formatado com dados reais
    await page.getByRole('button', { name: 'WhatsApp', exact: true }).click()
    await expect(page.getByTestId('whatsapp-preview')).toContainText('ESCALA DE TRABALHO')
    await page.getByRole('button', { name: 'Copiar texto' }).click()
    const clip = (await page.evaluate(() => navigator.clipboard.readText())).split('\r').join('') // o Windows normaliza para CRLF
    expect(clip.split('\n').slice(0, 3)).toEqual(['ESCALA DE TRABALHO', STORE, 'Período: 14/12 a 20/12'])
    expect(clip).toMatch(/Funcionário: Ana E2E/)
    expect(clip).toMatch(/Segunda: (FOLGA|\d\dh)/)

    // troca de loja pela barra da escala (Bangu não tem escala: abre o assistente já com a loja escolhida)
    await page.keyboard.press('Escape')
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
    await expect(page).toHaveURL(/\/escalas\/nova\?loja=/)
    await expect(page.getByRole('heading', { name: 'Nova escala' })).toBeVisible()
    await page.goto(approvedScheduleUrl)
    await page.getByRole('button', { name: 'Exportar' }).click()
    await expect(preview.locator('canvas').first()).toBeVisible()

    // modelos gerencial e individual mudam o documento
    await page.getByRole('button', { name: 'PDF', exact: true }).click()
    await page.getByText('Relatório gerencial').click()
    await expect(preview.locator('canvas').first()).toBeVisible()
    await page.getByText('Escala individual').click()
    await expect(page.getByText(/\d+ páginas/)).toBeVisible()
    // cada troca encerra o documento anterior: só fica o worker do PDF atual
    await expect(preview.locator('canvas').first()).toBeVisible()
    await expect.poll(() => page.workers().length).toBeLessThanOrEqual(1)
  })

  test('gestor de loja não vê dados de outras lojas, não acessa escala alheia nem exporta', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('link', { name: 'Lojas' }).click()
    await expect(page.getByRole('link', { name: 'Peixaria JB de Bangu' })).toBeVisible()
    await expect(page.getByRole('link', { name: STORE })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Nova loja' })).toHaveCount(0)
    // escala de outra loja: sem permissão, sem exportação
    await page.goto(approvedScheduleUrl)
    await expect(page.getByText(/não tem permissão para acessá-lo/i)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Exportar' })).toHaveCount(0)
  })

  test('cadastro exige dias para folga fixa; gestor vê jornada e escala do funcionário', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await page.getByRole('button', { name: /Ações de Funcionário Demo 01/ }).click()
    await page.getByRole('menuitem', { name: 'Ver jornada e escala' }).click()
    await expect(page.getByText('Jornada contratual:')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Novo funcionário' }).click()
    await page.getByLabel('Nome completo').fill('Teste Folga Fixa')
    await page.getByLabel('Tipo de folga').selectOption('fixa')
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByText('Folga fixa: marque ao menos um dia de folga fixa.')).toBeVisible()
  })

  test('lista de funcionários: filtros, ordenação e menu de ações por teclado', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await page.getByLabel('Pesquisar por nome').fill('Demo 05')
    await expect(page.getByRole('button', { name: 'Funcionário Demo 05', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Funcionário Demo 06', exact: true })).toHaveCount(0)
    await page.getByLabel('Pesquisar por nome').fill('')
    await page.getByLabel('Filtrar por loja').selectOption({ label: 'Peixaria Águas Claras' })
    await expect(page.getByRole('button', { name: /Ações de Funcionário Demo 09/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Ações de Funcionário Demo 01$/ })).toHaveCount(0)
    // menu: abre com Enter, navega com setas, fecha com Esc
    const menu = page.getByRole('button', { name: /Ações de Funcionário Demo 09/ })
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
  })

  test('exclui turno e rascunho pelo menu de ações (exclusão lógica)', async ({ page }) => {
    await login(page, 'admin@demo.local')
    // turno temporário criado e excluído pela tela
    await page.getByRole('link', { name: 'Turnos' }).click()
    await page.getByRole('button', { name: 'Novo turno' }).click()
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
    await page.getByLabel('Nome do turno').fill('Temporário')
    await page.getByLabel('Entrada').fill('10:00')
    await page.getByLabel('Saída').fill('14:00')
    await page.getByLabel('Intervalo (minutos)').fill('15')
    await page.getByRole('button', { name: 'Salvar turno' }).click()
    await page.getByRole('button', { name: `Ações do turno Temporário (${STORE})` }).click()
    await page.getByRole('menuitem', { name: 'Excluir' }).click()
    await page.getByRole('button', { name: 'Excluir turno' }).click()
    await expect(page.getByRole('cell', { name: /Temporário/ })).toHaveCount(0)

    // um rascunho da loja de teste é excluído pela lista de escalas
    await page.goto('/escalas')
    await page.getByRole('combobox', { name: 'Filtrar por situação' }).selectOption('rascunho')
    await page.getByRole('combobox', { name: 'Filtrar por loja' }).selectOption({ label: STORE })
    const before = await page.getByRole('button', { name: /^Ações da escala/ }).count()
    expect(before).toBeGreaterThan(0)
    await page.getByRole('button', { name: /^Ações da escala/ }).first().click()
    await page.getByRole('menuitem', { name: 'Excluir' }).click()
    await page.getByRole('button', { name: 'Excluir escala' }).click()
    await expect(page.getByRole('button', { name: /^Ações da escala/ })).toHaveCount(before - 1)
  })

  test('horário de pico: cadastra antes de gerar, o sábado recebe a equipe e a falta aparece', async ({ page }) => {
    await login(page, 'admin@demo.local')
    const open = async () => {
      await page.goto('/escalas/nova')
      await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
      await page.getByLabel('Data inicial').fill('2027-04-05')
      await page.getByLabel('Data final').fill('2027-04-11')
      await expect(page.getByText('Configuração carregada')).toBeVisible()
    }
    await open()
    await page.getByRole('button', { name: 'Adicionar pico' }).click()
    const item = page.getByRole('listitem', { name: 'Pico 1' })
    await item.getByLabel('Pessoas').fill('5')
    await expect(item.getByText(/pede 5, há 7 pessoas disponíveis/)).toBeVisible()

    // horário impossível avisa; horário invertido bloqueia
    await item.getByLabel('Até').fill('09:00')
    await expect(item.getByText('O fim do pico deve ser depois do início.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'GERAR ESCALA' })).toBeDisabled()
    await item.getByLabel('Até').fill('18:00')
    await expect(item.getByText(/Nenhum turno cobre esse horário inteiro/)).toBeVisible()
    await item.getByLabel('Até').fill('14:00')

    await page.getByRole('button', { name: 'Salvar na loja' }).click()
    await expect(page.getByText('Horários de pico salvos')).toBeVisible()
    await open()
    await expect(page.getByRole('listitem', { name: 'Pico 1' }).getByLabel('Pessoas')).toHaveValue('5')

    await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
    await expect(page.getByText('Viável — cobertura atendida')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Horários de pico' }).getByText('5/5')).toBeVisible()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
    await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)

    const savedUrl = page.url()

    // mudar o pico da loja não muda a escala já gerada
    await open()
    await page.getByRole('listitem', { name: 'Pico 1' }).getByLabel('Pessoas').fill('9')
    await page.getByRole('button', { name: 'Salvar na loja' }).click()
    await expect(page.getByText('Horários de pico salvos')).toBeVisible()
    await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
    await expect(page.getByText('Inviável (comprovado)')).toBeVisible()
    await expect(page.getByText(/Faltam funcionários no pico de 10\/04/)).toBeVisible()
    await page.goto(savedUrl)
    await expect(page.getByRole('region', { name: 'Horários de pico' }).getByText('5/5')).toBeVisible()

    await open()
    await page.getByRole('listitem', { name: 'Pico 1' }).getByRole('button', { name: 'Remover' }).click()
    await page.getByRole('button', { name: 'Salvar na loja' }).click()
    await expect(page.getByText('Horários de pico salvos')).toBeVisible()
  })

  test('monta escala manual: pincel, mover, arrastar, desfazer, salvar, retirar e incluir funcionário', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.goto('/escalas/nova')
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
    await page.getByLabel('Data inicial').fill('2027-03-01')
    await page.getByLabel('Data final').fill('2027-03-07')
    await expect(page.getByText('Configuração carregada')).toBeVisible()
    await page.getByRole('button', { name: 'Montar manualmente' }).click()
    await expect(page.getByText('Montada manualmente')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gerar novamente' })).toHaveCount(0)

    const cell = (day: string) => page.getByRole('button', { name: new RegExp(`^Ana E2E ${rand}, \\S+ ${day}/03:`) })
    const brush = page.getByRole('group', { name: 'Pincel' })
    await brush.getByRole('button', { name: 'Abertura' }).click()
    for (const d of ['01', '02', '03', '04', '05']) await cell(d).click()
    await page.keyboard.press('Escape')
    const row = page.getByRole('row', { name: new RegExp(`Ana E2E ${rand}`) })
    await expect(row.getByRole('cell', { name: '42h00' })).toBeVisible()

    // sair sem salvar pede confirmação
    await page.getByRole('button', { name: 'Voltar', exact: true }).click()
    await expect(page.getByRole('dialog', { name: 'Descartar a escala atual?' })).toBeVisible()
    await page.getByRole('dialog', { name: 'Descartar a escala atual?' }).getByRole('button', { name: 'Cancelar' }).click()

    // mover pelo painel e desfazer
    await cell('01').click()
    await page.getByLabel('Mover para outro dia').selectOption('2027-03-06')
    await page.getByRole('button', { name: 'Mover', exact: true }).click()
    await expect(cell('06')).toHaveAttribute('aria-label', /07:00/)
    await expect(cell('01')).toHaveAttribute('aria-label', /Folga/)
    await page.getByRole('button', { name: 'Desfazer' }).click()
    await expect(cell('01')).toHaveAttribute('aria-label', /07:00/)

    // arrastar: troca com o colega no mesmo dia
    const other = page.getByRole('button', { name: new RegExp(`^Func E2E ${rand} 1, \\S+ 01/03:`) })
    await cell('01').dragTo(other)
    await expect(other).toHaveAttribute('aria-label', /07:00/)
    await expect(cell('01')).toHaveAttribute('aria-label', /Folga/)

    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
    await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
    await page.reload()
    await expect(page.getByText('Geração: Montada manualmente')).toBeVisible()
    await expect(cell('02')).toHaveAttribute('aria-label', /07:00/)

    // retirar e incluir de volta
    await cell('02').click()
    await page.getByRole('button', { name: 'Retirar da escala' }).click()
    await page.getByRole('dialog', { name: 'Retirar da escala' }).getByRole('button', { name: 'Retirar', exact: true }).click()
    await expect(cell('02')).toHaveCount(0)
    await page.getByRole('button', { name: 'Salvar rascunho' }).click()
    await expect(page.getByText('Rascunho salvo e validado')).toBeVisible()
    await page.reload()
    await expect(other).toBeVisible()
    await expect(cell('02')).toHaveCount(0)
    await page.getByRole('button', { name: 'Incluir funcionário' }).click()
    await page.getByLabel('Funcionário', { exact: true }).selectOption({ label: `Ana E2E ${rand}` })
    await page.getByRole('button', { name: 'Incluir', exact: true }).click()
    await expect(cell('02')).toHaveAttribute('aria-label', /Folga/)
    await page.getByRole('button', { name: 'Salvar rascunho' }).click()
    await page.reload()
    await expect(cell('02')).toBeVisible()
  })

  test('administrador cria gestor pelo app; o último administrador não se rebaixa', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.goto('/configuracoes')
    await page.getByRole('tab', { name: 'Usuários' }).click()
    await page.getByRole('button', { name: 'Novo usuário' }).click()
    const form = page.getByRole('dialog', { name: 'Novo usuário' })
    await form.getByRole('button', { name: 'Criar usuário' }).click()
    await expect(form.getByText('Informe o nome.')).toBeVisible()
    await form.getByLabel('Nome', { exact: true }).fill(`Gestor ${rand}`)
    await form.getByLabel('E-mail').fill(`gestor-${rand.toLowerCase()}@demo.local`)
    await form.getByLabel('Senha inicial').fill('senha-forte-123')
    await form.getByLabel(STORE).check()
    await form.getByRole('button', { name: 'Criar usuário' }).click()
    await expect(page.getByLabel(`Perfil de Gestor ${rand}`)).toHaveValue('manager')

    // trocar o próprio perfil pede confirmação e o banco recusa, por ser o último administrador
    await page.getByLabel('Perfil de Administrador Demo').selectOption('manager')
    await page.getByRole('dialog', { name: 'Alterar acesso' }).getByRole('button', { name: 'Alterar acesso' }).click()
    await expect(page.getByText(/último administrador ativo/)).toBeVisible()
    await expect(page.getByLabel('Perfil de Administrador Demo')).toHaveValue('admin')
  })

  test('meu perfil: troca o próprio nome e a senha', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('button', { name: /menu do usuário/ }).click()
    await page.getByRole('menuitem', { name: 'Meu perfil' }).click()
    await expect(page.getByRole('heading', { name: 'Meu perfil' })).toBeVisible()
    await expect(page.getByLabel('E-mail')).toHaveValue('gestor@demo.local')
    await expect(page.getByLabel('Perfil de acesso')).toHaveValue('Gestor de loja')

    const name = page.getByLabel('Nome', { exact: true })
    const original = await name.inputValue()
    await name.fill(' ')
    await page.getByRole('button', { name: 'Salvar nome' }).click()
    await expect(page.getByText('Informe ao menos 2 letras.')).toBeVisible()
    await name.fill(`Gestora ${rand}`)
    await page.getByRole('button', { name: 'Salvar nome' }).click()
    await expect(page.getByText('Nome atualizado')).toBeVisible()
    await expect(page.getByRole('banner').getByText(`Gestora ${rand}`)).toBeVisible() // topo atualiza sem recarregar

    // senha: confere a repetição; troca, entra com a nova e volta à de demonstração
    await page.getByLabel('Nova senha', { exact: true }).fill('nova-senha-123')
    await page.getByLabel('Confirmar nova senha').fill('outra-coisa-123')
    await page.getByRole('button', { name: 'Trocar senha' }).click()
    await expect(page.getByText('As senhas não conferem.')).toBeVisible()
    await page.getByLabel('Confirmar nova senha').fill('nova-senha-123')
    await page.getByRole('button', { name: 'Trocar senha' }).click()
    await expect(page.getByText('Senha alterada')).toBeVisible()
    const c = await loginAs('gestor@demo.local', 'nova-senha-123')
    must(await c.auth.updateUser({ password: 'demo1234' }), 'restaurar senha')
    must(await c.rpc('update_my_profile', { p_full_name: original }), 'restaurar nome')
  })

  test('folguista: cadastro pelo admin, loja coberta (dia fixo e outra função), origem reservada e depois completa, aprova as duas', async ({ page }) => {
    const A = `Origem E2E ${rand}`
    const B = `Coberta E2E ${rand}`
    const FL = `Folguista E2E ${rand}`
    const admin = await loginAs('admin@demo.local')
    const id = async (table: 'departments' | 'job_roles', name: string) => (must(await admin.from(table).select('id').eq('name', name).single(), name) as { id: string }).id
    const [peix, acou, peixeiro] = [await id('departments', 'Peixaria'), await id('departments', 'Açougue'), await id('job_roles', 'Peixeiro')]
    const mk = async (name: string, code: string) => {
      const store = must(await admin.from('stores').insert({ name, code }).select('id').single(), 'loja') as { id: string }
      const shift = must(await admin.from('shifts').insert({ store_id: store.id, name: 'Abertura', start_time: '07:00', end_time: '16:24', break_minutes: 60 }).select('id').single(), 'turno') as { id: string }
      return { store: store.id, shift: shift.id }
    }
    const a = await mk(A, `OA${rand}`)
    const b = await mk(B, `CB${rand}`)
    must(await admin.from('employees').insert([
      { store_id: a.store, full_name: FL, department_id: peix, job_role_id: peixeiro, weekly_minutes: 2640, default_shift_id: a.shift },
      ...Array.from({ length: 4 }, (_, i) => ({ store_id: a.store, full_name: `Fixo E2E ${rand} ${i + 1}`, department_id: peix, job_role_id: peixeiro, weekly_minutes: 2640, default_shift_id: a.shift })),
    ]).select('id'), 'equipe da origem')
    // origem: 1 peixeiro por dia; coberta: falta de "Açougue, qualquer função" na quinta
    must(await admin.from('coverage_requirements').insert([0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ store_id: a.store, weekday, department_id: peix, job_role_id: null, shift_id: a.shift, min_count: 1 }))).select('id'), 'cobertura A')
    must(await admin.from('coverage_requirements').insert({ store_id: b.store, weekday: 3, department_id: acou, job_role_id: null, shift_id: b.shift, min_count: 1 }).select('id'), 'cobertura B')
    must(await admin.from('work_rules').update({ rh_validated: true }).eq('is_default', true).select('id'), 'validar regra')

    try {
      // 1. admin marca o folguista: cobre B, terça fixa em B, Balconista no Açougue
      await login(page, 'admin@demo.local')
      await page.goto('/funcionarios')
      await page.getByRole('button', { name: FL, exact: true }).click()
      await page.getByLabel('Cobre folgas em outras lojas').check()
      await page.getByLabel(B, { exact: true }).check()
      await page.getByLabel('Terça', { exact: true }).selectOption({ label: B })
      await page.getByLabel('Setor da função extra').selectOption({ label: 'Açougue' })
      await page.getByLabel('Função extra', { exact: true }).selectOption({ label: 'Balconista' })
      await page.getByRole('button', { name: 'Adicionar função' }).click()
      await expect(page.getByText('Balconista · Açougue')).toBeVisible()
      await page.getByRole('button', { name: 'Salvar funcionário' }).click()
      await expect(page.getByRole('button', { name: FL, exact: true })).toBeVisible()
      await expect(page.getByRole('row', { name: new RegExp(FL) }).getByText('Folguista', { exact: true })).toBeVisible()

      const wizard = async (store: string) => {
        await page.goto('/escalas/nova')
        await page.getByLabel('Loja', { exact: true }).selectOption({ label: store })
        await page.getByLabel('Data inicial').fill('2031-03-03')
        await page.getByLabel('Data final').fill('2031-03-09')
        await expect(page.getByText('Configuração carregada')).toBeVisible()
      }
      const generate = async () => {
        await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
        await expect(page.getByText('Viável — cobertura atendida')).toBeVisible()
        await page.getByRole('button', { name: 'Continuar' }).click()
        await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
        await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
        await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
      }
      const cell = (day: string) => page.getByRole('button', { name: new RegExp(`^${FL}, \\S+ ${day}: `) })

      // 5 (antes): origem gerada antes da coberta → dias livres reservados, com aviso e ordem sugerida
      await wizard(A)
      await expect(page.getByText(new RegExp(`Gere ${B} antes desta loja`))).toBeVisible()
      await generate()
      await expect(cell('04/03')).toHaveAccessibleName(/Outra loja/)
      await expect(page.getByRole('button', { name: new RegExp(`^${FL}, .*: 07:00–16:24`) })).toHaveCount(0)

      // 2. gerar B: terça (fixa) e quinta como Balconista no Açougue (a célula mostra a função do dia)
      await wizard(B)
      await expect(page.getByText(new RegExp(`${FL} \\(origem ${A}; fixo ter aqui; cobre ${B}\\)`))).toBeVisible()
      await generate()
      await expect(cell('04/03')).toHaveAccessibleName(/07:00–16:24/)
      await expect(cell('06/03')).toHaveAccessibleName(/07:00–16:24 Balconista · Açougue/)
      await expect(page.getByRole('button', { name: new RegExp(`^${FL}, .*: 07:00–16:24`) })).toHaveCount(2)
      const urlB = page.url()

      // 3. gerar A de novo: completa a semana (3 dias aqui) e mostra "Em outra loja" nos dias de B
      await wizard(A)
      await expect(page.getByText(new RegExp(`Gere ${B} antes desta loja`))).toHaveCount(0)
      await generate()
      await expect(cell('04/03')).toHaveAccessibleName(new RegExp(`Outra loja ${B}`))
      await expect(cell('06/03')).toHaveAccessibleName(new RegExp(`Outra loja ${B}`))
      await expect(page.getByRole('button', { name: new RegExp(`^${FL}, .*: 07:00–16:24`) })).toHaveCount(3)
      const urlA = page.url()

      // 4. aprovar B e A sem conflito (a validação soma as duas lojas)
      for (const url of [urlB, urlA]) {
        await page.goto(url)
        await page.getByRole('button', { name: 'Validar' }).click()
        await expect(page.getByText('Validação concluída')).toBeVisible()
        await page.getByRole('button', { name: 'Aprovar' }).click()
        await page.getByRole('button', { name: 'Aprovar escala' }).click()
        await expect(page.getByText('Escala aprovada', { exact: true }).first()).toBeVisible()
      }
    } finally {
      must(await admin.from('work_rules').update({ rh_validated: false }).eq('is_default', true).select('id'), 'restaurar regra')
    }
  })

  test('edita o horário de funcionamento pelo menu da loja e pela página da loja', async ({ page }) => {
    const name = `Loja Horário ${rand}`
    await login(page, 'admin@demo.local')
    await page.getByRole('link', { name: 'Lojas' }).click()
    await page.getByRole('button', { name: 'Nova loja' }).click()
    await page.getByLabel('Nome da loja').fill(name)
    await page.getByLabel('Código interno').fill(`HR${rand}`)
    await page.getByRole('button', { name: 'Salvar loja' }).click()
    await expect(page.getByRole('link', { name })).toBeVisible()

    // pelo menu ⋯ da lista
    await page.getByRole('button', { name: `Ações da loja ${name}` }).click()
    await page.getByRole('menuitem', { name: 'Editar horário' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Abertura Segunda').fill('08:00')
    await dialog.getByLabel('Fechamento Segunda').fill('18:00')
    await dialog.getByRole('button', { name: 'Copiar segunda para terça a sexta' }).click()
    await expect(dialog.getByLabel('Abertura Sexta')).toHaveValue('08:00')
    await expect(dialog.getByLabel('Fechamento Sexta')).toHaveValue('18:00')
    await dialog.getByLabel('Abre Domingo').uncheck()
    await expect(dialog.getByLabel('Abertura Domingo')).toHaveCount(0)
    await dialog.getByLabel('Fechamento Sábado').fill('06:00')
    await dialog.getByRole('button', { name: 'Salvar horário' }).click()
    await expect(dialog.getByText('O fechamento deve ser depois da abertura.')).toBeVisible()
    await dialog.getByLabel('Fechamento Sábado').fill('13:00')
    await dialog.getByRole('button', { name: 'Salvar horário' }).click()
    await expect(dialog).toHaveCount(0)

    // a página da loja mostra o novo horário e também permite editar
    await page.getByRole('link', { name }).click()
    const card = page.locator('dl').first()
    await expect(card.getByText('08:00 às 18:00')).toHaveCount(5)
    await expect(card.getByText('07:00 às 13:00')).toBeVisible()
    await expect(card.getByText('Fechada')).toBeVisible()
    await page.getByRole('button', { name: 'Editar horário' }).click()
    await expect(dialog.getByLabel('Abertura Segunda')).toHaveValue('08:00')
    await dialog.getByLabel('Abre Domingo').check()
    await dialog.getByLabel('Abertura Domingo').fill('09:00')
    await dialog.getByLabel('Fechamento Domingo').fill('12:00')
    await dialog.getByRole('button', { name: 'Salvar horário' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(card.getByText('09:00 às 12:00')).toBeVisible()
    await expect(card.getByText('Fechada')).toHaveCount(0)
  })

  test('gestor vê o horário da loja, mas não edita', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('link', { name: 'Lojas' }).click()
    await page.getByRole('link', { name: 'Peixaria JB de Bangu' }).click()
    await expect(page.getByRole('heading', { name: 'Horário de funcionamento' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Editar horário' })).toHaveCount(0)
  })

  test('simulador calcula o exemplo do enunciado', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.getByRole('link', { name: 'Simulador 5x2' }).click()
    await page.getByLabel('Quantidade de funcionários').fill('8')
    for (const d of ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']) await page.getByLabel(`Pessoas necessárias na ${d}`).fill('6')
    await expect(page.getByTestId('sim-verdict')).toHaveText('Faltam pessoas: contrate 1 funcionário')
    await expect(page.getByText('40 dias de trabalho', { exact: true })).toBeVisible()
    await expect(page.getByText('42 dias de trabalho', { exact: true })).toBeVisible()
    await expect(page.getByText('Equipe mínima: 9')).toBeVisible()
    await expect(page.getByText('estimativa da semana inteira', { exact: true })).toBeVisible()
  })

  test('menu lateral recolhe e lembra a preferência', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.getByRole('button', { name: 'Recolher menu' }).click()
    await expect(page.getByRole('button', { name: 'Expandir menu' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Expandir menu' })).toBeVisible()
    await page.getByRole('button', { name: 'Expandir menu' }).click()
    await expect(page.getByRole('button', { name: 'Recolher menu' })).toBeVisible()
  })
})

test.describe('responsividade (celular)', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('menu recolhe e abre; telas principais sem rolagem horizontal da página', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeVisible()
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await expect(page.getByRole('heading', { name: 'Funcionários' })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    expect(overflow).toBe(false)
  })

  test('escala no celular: lê por dia, edita e mostra a barra de salvar', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.goto('/escalas/nova')
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
    await page.getByLabel('Data inicial').fill('2027-05-03')
    await page.getByLabel('Data final').fill('2027-05-09')
    await expect(page.getByText('Configuração carregada')).toBeVisible()
    await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
    const list = page.getByRole('list', { name: 'Equipe em 03/05' })
    await expect(list.getByRole('listitem')).toHaveCount(8)
    // Continuar fica visível sem rolar
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeInViewport()
    await page.getByRole('button', { name: 'Continuar' }).click()
    await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
    await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)

    await page.getByRole('group', { name: 'Dia da escala' }).getByRole('button', { name: /TER/i }).click()
    await page.getByRole('list', { name: 'Equipe em 04/05' }).getByRole('button', { name: /Folga/ }).first().click()
    await page.getByRole('button', { name: 'Indisponível' }).click()
    await page.getByLabel(/Registrar também/).uncheck()
    await page.getByRole('button', { name: 'Aplicar alteração' }).click()
    await expect(page.getByText(/alteração\(ões\) não salva\(s\)/)).toBeInViewport()
    await page.getByRole('button', { name: 'Salvar agora' }).click()
    await expect(page.getByText('Rascunho salvo e validado')).toBeVisible()
    await expect(page.getByText(/Salvo em/)).toBeVisible()
  })
})
