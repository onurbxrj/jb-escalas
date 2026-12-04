import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Testes de integração contra o Supabase local (npx supabase start). Rodar com: npm run test:db
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['src/**/*.db.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30_000,
  },
})
