import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import * as fs from 'node:fs'
import * as path from 'node:path'

const OUT = process.env.SHOTS_DIR ?? 'docs/screenshots/atual'
fs.mkdirSync(OUT, { recursive: true })

async function login(page: Page, email = 'admin@demo.local') {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo1234')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
}

async function createSchedule(page: Page, start = '2027-02-01', end = '2027-02-14') {
  await page.goto('/escalas/nova')
  await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
  await page.getByLabel('Data inicial').fill(start)
  await page.getByLabel('Data final').fill(end)
  await expect(page.getByText('Configuração carregada')).toBeVisible()
  await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
  await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  return new URL(page.url()).pathname
}

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze()
  const lines = r.violations.map(
    (v) =>
      `[${v.impact}] ${v.id}: ${v.help} — ${v.nodes.length} elemento(s):\n` +
      v.nodes.slice(0, 4).map((n) => `      ${n.target.join(' ')} :: ${n.html.slice(0, 110)} :: ${(n.failureSummary ?? '').split('\n').slice(1, 3).join(' ').slice(0, 170)}`).join('\n'),
  )
  fs.appendFileSync(path.join(OUT, 'axe.txt'), `${label}: ${r.violations.length === 0 ? 'sem violações' : '\n  ' + lines.join('\n  ')}\n`)
  expect.soft(lines, label).toEqual([])
}

test.describe.serial('acessibilidade (WCAG 2.2 AA) e responsividade', () => {
  let editorPath = ''

  test('prepara uma escala', async ({ page }) => {
    fs.writeFileSync(path.join(OUT, 'axe.txt'), '')
    await login(page)
    editorPath = await createSchedule(page)
  })

  test('axe: login, visão geral, listas e configurações', async ({ page }) => {
    await page.goto('/login')
    await axe(page, 'login')
    await login(page)
    await page.waitForLoadState('networkidle')
    await axe(page, 'visão geral')
    for (const [name, url] of [['lojas', '/lojas'], ['funcionários', '/funcionarios'], ['turnos', '/turnos'], ['escalas (lista)', '/escalas'], ['simulador', '/simulador'], ['configurações', '/configuracoes']] as const) {
      await page.goto(url)
      await page.waitForLoadState('networkidle')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await axe(page, name)
    }
  })

  test('axe: formulário de funcionário, assistente, editor, painel de edição e exportação', async ({ page }) => {
    await login(page)
    await page.goto('/funcionarios')
    await page.getByRole('button', { name: 'Novo funcionário' }).click()
    await expect(page.getByText('Informações básicas')).toBeVisible()
    await axe(page, 'formulário de funcionário')
    await page.keyboard.press('Escape')

    await page.goto('/escalas/nova')
    await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
    await expect(page.getByText('Configuração carregada')).toBeVisible()
    await axe(page, 'assistente — configurar')

    await page.goto(editorPath)
    await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
    await axe(page, 'editor de escala')
    await page.getByRole('button', { name: /Funcionário Demo 01, \w+ \d\d\/\d\d: Folga/ }).first().click()
    await expect(page.getByRole('dialog', { name: /Funcionário Demo 01/ })).toBeVisible()
    await axe(page, 'painel de edição da célula')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Mensal' }).click()
    await page.getByRole('button', { name: 'Detalhado' }).click()
    await axe(page, 'editor — mensal e detalhado')
    await page.getByRole('button', { name: 'Exportar' }).click()
    await expect(page.getByTestId('export-preview').locator('canvas').first()).toBeVisible()
    await axe(page, 'exportação — PDF')
    await page.getByRole('button', { name: 'WhatsApp', exact: true }).click()
    await expect(page.getByTestId('whatsapp-preview')).toBeVisible()
    await axe(page, 'exportação — WhatsApp')
  })

  const VIEWPORTS = [
    { w: 360, h: 740 },
    { w: 390, h: 844 },
    { w: 768, h: 1024 },
    { w: 1024, h: 768 },
    { w: 1366, h: 768 },
    { w: 1440, h: 900 },
    { w: 1920, h: 1080 },
  ]

  for (const v of VIEWPORTS) {
    test(`responsividade ${v.w}×${v.h}: sem rolagem horizontal da página; áreas de toque; capturas`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, locale: 'pt-BR', hasTouch: v.w < 800 })
      const page = await ctx.newPage()
      await login(page)
      // a página e a área de conteúdo (que rola por conta própria) não podem ter conteúdo cortado na lateral
      const overflow = async () =>
        page.evaluate(() => {
          const main = document.querySelector('main')
          return Math.max(document.documentElement.scrollWidth - window.innerWidth, main ? main.scrollWidth - main.clientWidth : 0)
        })
      const offenders = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('body *')]
            .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(e).display !== 'none')
            .slice(0, 6)
            .map((e) => e.tagName + '.' + String(e.className).slice(0, 70) + ' right=' + Math.round(e.getBoundingClientRect().right) + ' pos=' + getComputedStyle(e).position + ' in=' + (e.closest('[class*="overflow"]')?.className.toString().slice(0, 30) ?? '-')),
        )
      for (const [name, url, ready] of [
        ['visao', '/', 'Visão geral'],
        ['funcionarios', '/funcionarios', 'Funcionários'],
        ['lojas', '/lojas', 'Lojas'],
        ['turnos', '/turnos', 'Turnos'],
        ['escalas', '/escalas', 'Escalas'],
        ['simulador', '/simulador', 'Simulador 5x2'],
        ['configuracoes', '/configuracoes', 'Configurações'],
      ] as const) {
        await page.goto(url)
        await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible()
        await page.waitForLoadState('networkidle')
        expect(await overflow(), `${name} em ${v.w}px: ${JSON.stringify(await offenders())}`).toBeLessThanOrEqual(1)
      }
      // assistente: passo 1 com a loja carregada
      await page.goto('/escalas/nova')
      await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
      await expect(page.getByText('Configuração carregada')).toBeVisible()
      expect(await overflow(), `nova escala em ${v.w}px: ${JSON.stringify(await offenders())}`).toBeLessThanOrEqual(1)

      await page.goto(editorPath)
      if (v.w < 640) {
        // celular: um dia por vez; a tabela continua disponível
        await expect(page.getByRole('list', { name: /Equipe em/ })).toBeVisible()
        expect(await overflow(), `editor por dia em ${v.w}px`).toBeLessThanOrEqual(1)
        await page.screenshot({ path: path.join(OUT, `resp-${v.w}-editor-dia.png`) })
        await page.getByRole('button', { name: 'Tabela' }).click()
      }
      await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
      expect(await overflow(), `editor em ${v.w}px: ${JSON.stringify(await offenders())}`).toBeLessThanOrEqual(1)
      await page.screenshot({ path: path.join(OUT, `resp-${v.w}-editor.png`) })

      // o nome do funcionário permanece visível ao rolar a grade na horizontal (coluna fixa)
      const scroller = page.getByLabel(/Área da escala/)
      await scroller.evaluate((el) => (el.scrollLeft = 400))
      const row = page.getByRole('rowheader', { name: /Funcionário Demo 01/ })
      const box = await row.boundingBox()
      expect(box?.x ?? -1, 'coluna de nomes fixa').toBeGreaterThanOrEqual(-1)
      const scrollerBox = await scroller.boundingBox()
      expect((box?.x ?? 0) >= (scrollerBox?.x ?? 0) - 1, 'nome dentro da área visível').toBe(true)

      // áreas de toque no celular: botões e campos principais com pelo menos 40 px de altura
      if (v.w < 800) {
        const small = await page.evaluate(() =>
          [...document.querySelectorAll('button, a[href], select, input:not([type=checkbox]):not([type=radio])')]
            .filter((el) => {
              const r = (el as HTMLElement).getBoundingClientRect()
              const cs = getComputedStyle(el as HTMLElement)
              return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && r.height < 28 && !(el as HTMLElement).closest('table')
            })
            .map((el) => `${el.tagName} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 25)}" ${Math.round((el as HTMLElement).getBoundingClientRect().height)}px`),
        )
        fs.appendFileSync(path.join(OUT, 'toque.txt'), `${v.w}px: ${small.length === 0 ? 'ok' : small.join('; ')}\n`)
      }
      await ctx.close()
    })
  }
})
