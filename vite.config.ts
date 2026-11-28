import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // bibliotecas de exportação são carregadas sob demanda; pré-empacotar evita recarga da página em desenvolvimento
  optimizeDeps: { include: ['exceljs', 'jspdf', 'jspdf-autotable'] },
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // auditoria pesada do motor fica fora do 'npm test' (rodar com npm run test:audit)
    exclude: ['**/node_modules/**', '**/*.db.test.ts', '**/audit/**'],
    environment: 'node',
  },
})
