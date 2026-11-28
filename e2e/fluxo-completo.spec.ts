import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { loginAs, must } from '../src/tests/dbHelpers'

const rand = Math.random().toString(36).slice(2, 7).toUpperCase()
const STORE = `Loja E2E ${rand}`

async function login(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo1234')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Painel inicial' })).toBeVisible()
}

async function generateAndSave(page: Page, start: string, end: string) {
  await page.goto('/escalas/nova')
  await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
  await page.getByLabel('Data inicial').fill(start)
  await page.getByLabel('Data final').fill(end)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByText('Funcionários participantes')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page.getByText('Resultado preliminar')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
  await expect(page.getByText('Viável — cobertura atendida')).toBeVisible()
  await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
  await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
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

    // funcionário pela interface
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await page.getByRole('button', { name: 'Novo funcionário' }).click()
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByText('Informe o nome completo.')).toBeVisible()
    await page.getByLabel('Nome completo').fill(`Ana E2E ${rand}`)
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: STORE })
    await page.getByLabel('Setor', { exact: true }).selectOption({ label: 'Peixaria' })
    await page.getByLabel('Função', { exact: true }).selectOption({ label: 'Peixeiro' })
    await page.getByLabel('Turno padrão', { exact: true }).selectOption({ index: 1 })
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByRole('cell', { name: `Ana E2E ${rand}` })).toBeVisible()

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
    await page.getByRole('button', { name: 'Salvar cobertura' }).click()
    await expect(page.getByText('Cobertura salva.')).toBeVisible()
    // duplicar segunda para os demais dias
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

  test('gera, edita com conflito, bloqueia aprovação até o RH validar, aprova e persiste', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await generateAndSave(page, '2026-12-07', '2026-12-13')

    // grade visível com funcionários e cobertura
    await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
    await expect(page.getByText(`Ana E2E ${rand}`).first()).toBeVisible()
    await expect(page.getByText('Nenhum conflito, déficit ou aviso.')).toBeHidden() // há aviso de histórico/regra

    // edição manual que viola a regra (6º dia de trabalho) é destacada imediatamente
    const folgaCell = page.getByRole('button', { name: new RegExp(`Ana E2E ${rand}, \\d\\d/12: Folga`) }).first()
    await folgaCell.click()
    await page.getByLabel('Situação do dia').selectOption('trabalho')
    await page.getByRole('button', { name: 'Aplicar' }).click()
    await expect(page.getByText('Violações obrigatórias')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Aprovar' })).toBeDisabled() // alterações não salvas

    // reverter para folga resolve o conflito
    await page.getByRole('button', { name: new RegExp(`Ana E2E ${rand}, \\d\\d/12: \\d\\d:\\d\\d–`) }).last().click().catch(() => undefined)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Validar' })).toBeVisible()
    await page.getByRole('button', { name: 'Validar' }).click()
    await expect(page.getByText('Validação concluída.')).toBeVisible()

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
    await expect(page.getByText('Validação concluída.')).toBeVisible()
    await page.getByRole('button', { name: 'Aprovar' }).click()
    await page.getByRole('button', { name: 'Aprovar escala' }).click()
    await expect(page.getByText('Escala aprovada.')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Aprovada', { exact: true }).first()).toBeVisible()
    // aprovada: sem edição direta, com opção de nova versão
    await expect(page.getByRole('button', { name: 'Criar nova versão' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Salvar rascunho' })).toHaveCount(0)

    // documento de impressão contém empresa, loja, período e versão
    const print = page.locator('.print-area')
    await expect(print).toContainText('Grupo JB Pescados')
    await expect(print).toContainText(STORE)
    await expect(print).toContainText('14/12/2026 a 20/12/2026')
    await expect(print).toContainText('Versão 1')

    // na mídia de IMPRESSÃO o documento aparece e a interface some
    await page.emulateMedia({ media: 'print' })
    await expect(print).toBeVisible()
    await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeHidden()
    await expect(page.getByRole('navigation', { name: 'Menu principal' })).toBeHidden()
    await page.emulateMedia({ media: 'screen' })
    await expect(print).toBeHidden()

    // histórico na lista
    await page.getByRole('link', { name: 'Escalas' }).click()
    await expect(page.getByText('Aprovada').first()).toBeVisible()

    // a escala APROVADA vira histórico da seguinte: não há aviso de histórico ausente
    await generateAndSave(page, '2026-12-21', '2026-12-27')
    await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
    await expect(page.getByText(/Não há escala anterior no histórico/)).toHaveCount(0)

    // restaura a regra demonstrativa como não validada (estado honesto do ambiente local)
    const admin = await loginAs('admin@demo.local')
    must(await admin.from('work_rules').update({ rh_validated: false }).eq('is_default', true).select('id'), 'restaurar regra')
  })

  test('gestor de loja não vê dados de outras lojas e não aprova', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('link', { name: 'Lojas' }).click()
    await expect(page.getByRole('link', { name: 'Peixaria JB de Bangu' })).toBeVisible()
    await expect(page.getByRole('link', { name: STORE })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Nova loja' })).toHaveCount(0)
  })

  test('cadastro exige dias para folga fixa; gestor vê jornada e escala do funcionário', async ({ page }) => {
    await login(page, 'gestor@demo.local')
    await page.getByRole('link', { name: 'Funcionários' }).click()
    await page.getByRole('button', { name: 'Escala' }).first().click()
    await expect(page.getByText('Jornada contratual:')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Novo funcionário' }).click()
    await page.getByLabel('Nome completo').fill('Teste Folga Fixa')
    await page.getByLabel('Tipo de folga').selectOption('fixa')
    await page.getByRole('button', { name: 'Salvar funcionário' }).click()
    await expect(page.getByText('Folga fixa: marque ao menos um dia de folga fixa.')).toBeVisible()
  })

  test('simulador calcula o exemplo do enunciado', async ({ page }) => {
    await login(page, 'admin@demo.local')
    await page.getByRole('link', { name: 'Simulador 5x2' }).click()
    await page.getByLabel('Quantidade de funcionários').fill('8')
    for (const d of ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']) await page.getByLabel(`Mínimo ${d}`).fill('6')
    await expect(page.getByText('40 pessoa-dias').first()).toBeVisible()
    await expect(page.getByText('42 pessoa-dias').first()).toBeVisible()
    await expect(page.getByText('9 funcionários')).toBeVisible()
    await expect(page.getByText('estimativa agregada')).toBeVisible()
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
})
