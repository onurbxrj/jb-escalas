import { defineConfig, devices } from '@playwright/test'

// Testes visuais (capturas de tela e verificações de layout em vários tamanhos). Rodar: npm run test:visual
// Pré-requisitos: Supabase local com seed (`npx supabase db reset`).
export default defineConfig({
  testDir: 'e2e-visual',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5173', locale: 'pt-BR', reducedMotion: 'reduce', ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
  webServer: {
    command: 'npm run dev -- --host localhost --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
