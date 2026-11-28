import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { loginAs, must } from '../src/tests/dbHelpers'

// Gera exemplos REAIS de exportação pelo próprio aplicativo (rascunho e aprovada).
const OUT = process.env.EXPORT_DIR ?? 'docs/exemplos-exportacao'
fs.mkdirSync(OUT, { recursive: true })

async function login(page: Page) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill('admin@demo.local')
  await page.getByLabel('Senha').fill('demo1234')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible()
}

async function generate(page: Page) {
  await page.goto('/escalas/nova')
  await page.getByLabel('Loja', { exact: true }).selectOption({ label: 'Peixaria JB de Bangu' })
  await page.getByLabel('Data inicial').fill('2027-02-01')
  await page.getByLabel('Data final').fill('2027-02-28')
  await expect(page.getByText('Configuração carregada')).toBeVisible()
  await page.getByRole('button', { name: 'GERAR ESCALA' }).click()
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: /Salvar como rascunho/ }).click()
  await expect(page).toHaveURL(/\/escalas\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('table', { name: 'Escala de trabalho' })).toBeVisible()
}

async function exportAs(page: Page, model: string, format: 'PDF' | 'Excel' | 'Imagem', button: string, name: string, extra?: () => Promise<void>) {
  await page.getByText(model, { exact: true }).click()
  await page.getByRole('button', { name: format, exact: true }).click()
  if (extra) await extra()
  await expect(page.getByTestId('export-preview')).toBeVisible()
  await page.waitForTimeout(900)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()])
  const ext = path.extname(dl.suggestedFilename())
  await dl.saveAs(path.join(OUT, `${name}${ext}`))
}

test('exemplos de exportação: rascunho e aprovada', async ({ page, context }) => {
  test.setTimeout(240_000)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await login(page)
  await generate(page)

  // ---- RASCUNHO ----
  await page.getByRole('button', { name: 'Exportar' }).click()
  await expect(page.getByTestId('export-preview').locator('canvas').first()).toBeVisible()
  await exportAs(page, 'Escala semanal', 'PDF', 'Baixar PDF', 'rascunho-semanal')
  await exportAs(page, 'Escala mensal', 'PDF', 'Baixar PDF', 'rascunho-mensal')
  await exportAs(page, 'Escala detalhada', 'PDF', 'Baixar PDF', 'rascunho-detalhada')
  await exportAs(page, 'Escala individual', 'PDF', 'Baixar PDF', 'rascunho-individual')
  await exportAs(page, 'Relatório gerencial', 'PDF', 'Baixar PDF', 'rascunho-gerencial')
  await exportAs(page, 'Escala semanal', 'Excel', 'Baixar Excel', 'escala')
  await exportAs(page, 'Escala semanal', 'Imagem', 'Baixar imagem', 'imagem-semanal')
  await exportAs(page, 'Escala mensal', 'Imagem', 'Baixar imagem', 'imagem-mensal')
  // A3 retrato
  await page.getByText('Escala semanal', { exact: true }).click()
  await page.getByRole('button', { name: 'PDF', exact: true }).click()
  await page.getByLabel('Papel').selectOption('a3')
  await page.getByLabel('Orientação').selectOption('portrait')
  await page.waitForTimeout(900)
  const [a3] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Baixar PDF' }).click()])
  await a3.saveAs(path.join(OUT, 'rascunho-semanal-A3-retrato.pdf'))
  // WhatsApp
  await page.getByRole('button', { name: 'WhatsApp', exact: true }).click()
  await page.getByRole('button', { name: 'Copiar texto' }).click()
  fs.writeFileSync(path.join(OUT, 'whatsapp.txt'), (await page.evaluate(() => navigator.clipboard.readText())).split('\r').join(''))
  await page.keyboard.press('Escape')

  // ---- APROVADA (RH valida a regra; nova geração; aprovação) ----
  const admin = await loginAs('admin@demo.local')
  must(await admin.from('work_rules').update({ rh_validated: true }).eq('is_default', true).select('id'), 'validar regra')
  try {
    await generate(page)
    await page.getByRole('button', { name: 'Validar' }).click()
    await expect(page.getByText('Validação concluída')).toBeVisible()
    await page.getByRole('button', { name: 'Aprovar' }).click()
    // déficit operacional exige justificativa registrada pelo administrador
    const just = page.getByLabel('Justificativa')
    if (await just.isVisible()) await just.fill('Déficit aceito pela gerência: reforço de domingo combinado com a equipe.')
    await page.getByRole('button', { name: 'Aprovar escala' }).click()
    await expect(page.getByText('Escala aprovada', { exact: true }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Exportar' }).click()
    await expect(page.getByTestId('export-preview').locator('canvas').first()).toBeVisible()
    await exportAs(page, 'Escala semanal', 'PDF', 'Baixar PDF', 'aprovada-semanal')
    await exportAs(page, 'Escala mensal', 'PDF', 'Baixar PDF', 'aprovada-mensal')
    await exportAs(page, 'Escala semanal', 'Imagem', 'Baixar imagem', 'aprovada-imagem-semanal')
  } finally {
    must(await admin.from('work_rules').update({ rh_validated: false }).eq('is_default', true).select('id'), 'restaurar regra')
  }
})
