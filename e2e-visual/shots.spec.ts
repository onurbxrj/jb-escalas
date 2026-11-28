import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import * as fs from 'node:fs'
import * as path from 'node:path'

// Captura as telas principais. SHOTS_DIR define a pasta (ex.: docs/screenshots/depois).
const DIR = process.env.SHOTS_DIR ?? 'docs/screenshots/atual'
fs.mkdirSync(DIR, { recursive: true })
const shot = (page: Page, name: string, full = false) => page.screenshot({ path: path.join(DIR, `${name}.png`), fullPage: full })

async function login(page: Page, email = 'admin@demo.local') {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo1234')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL('**/')
  await page.waitForLoadState('networkidle')
}

/** Gera e salva uma escala de Bangu pelo assistente de 3 passos; devolve a URL do editor. */
export async function createSchedule(page: Page, start = '2027-01-04', end = '2027-01-17') {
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
  return page.url()
}

test('capturas desktop', async ({ page }) => {
  await page.goto('/login')
  await shot(page, '01-login')
  await login(page)
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
  await shot(page, '02-painel')
  await page.goto('/lojas'); await page.waitForLoadState('networkidle'); await shot(page, '03-lojas')
  await page.goto('/funcionarios'); await page.waitForLoadState('networkidle'); await shot(page, '04-funcionarios')
  await page.getByRole('button', { name: 'Novo funcionário' }).click()
  await shot(page, '05-funcionario-form')
  await page.keyboard.press('Escape')
  await page.goto('/turnos'); await page.waitForLoadState('networkidle'); await shot(page, '06-turnos')
  await page.goto('/simulador'); await page.waitForLoadState('networkidle'); await shot(page, '07-simulador')
  await page.goto('/configuracoes'); await page.waitForLoadState('networkidle'); await shot(page, '08-configuracoes')

  await page.goto('/escalas/nova')
  await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
  await page.getByLabel('Data inicial').fill('2027-01-04')
  await page.getByLabel('Data final').fill('2027-01-17')
  await expect(page.getByText('Configuração carregada')).toBeVisible()
  await shot(page, '10-nova-configurar')
  await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  await shot(page, '12-nova-conferir', true)
  await page.getByRole('button', { name: 'Continuar' }).click()
  await shot(page, '12b-nova-finalizar')
  await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
  await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  await shot(page, '13-editor', true)

  // painel de edição com as consequências
  await page.getByRole('button', { name: /Funcionário Demo 01, \w+ \d\d\/\d\d: Folga/ }).first().click()
  await expect(page.getByRole('dialog', { name: /Funcionário Demo 01/ })).toBeVisible()
  await page.getByRole('button', { name: 'Trabalho', exact: true }).click()
  await shot(page, '14-editor-painel-edicao')
  await page.keyboard.press('Escape')

  // modo detalhado + mensal
  await page.getByRole('button', { name: 'Detalhado' }).click()
  await page.getByRole('button', { name: 'Mensal' }).click()
  await shot(page, '15-editor-mensal-detalhado')

  // exportação
  await page.getByRole('button', { name: 'Exportar' }).click()
  await expect(page.getByTestId('export-preview')).toBeVisible()
  await page.waitForTimeout(1200)
  await shot(page, '16-exportar-pdf')
  await page.getByRole('button', { name: 'Excel', exact: true }).click()
  await page.waitForTimeout(900)
  await shot(page, '17-exportar-excel')
  await page.getByRole('button', { name: 'Imagem', exact: true }).click()
  await expect(page.getByTestId('png-preview').first()).toBeVisible()
  await shot(page, '18-exportar-imagem')
  await page.getByRole('button', { name: 'WhatsApp', exact: true }).click()
  await expect(page.getByTestId('whatsapp-preview')).toBeVisible()
  await shot(page, '19-exportar-whatsapp')
})

test('capturas celular', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR' })
  const page = await ctx.newPage()
  await login(page)
  await shot(page, 'm01-painel', true)
  await page.goto('/escalas'); await page.waitForLoadState('networkidle')
  await page.getByRole('link', { name: /Peixaria JB de Bangu/ }).first().click()
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  await shot(page, 'm02-editor', true)
  await page.goto('/funcionarios'); await page.waitForLoadState('networkidle')
  await shot(page, 'm03-funcionarios')
  await ctx.close()
})
