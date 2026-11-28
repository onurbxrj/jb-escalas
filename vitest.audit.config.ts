import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Auditoria pesada do motor (centenas de cenários, oráculo independente, força bruta). Rodar com: npm run test:audit
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['src/domain/scheduling/audit/**/*.test.ts'],
    environment: 'node',
    testTimeout: 900_000,
  },
})
