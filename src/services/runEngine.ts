import { generateSchedule } from '@/domain/scheduling/engine'
import type { GenerationInput, GenerationResult } from '@/domain/scheduling/types'

type WorkerReply = { ok: true; result: GenerationResult } | { ok: false; error: string }

/** Gera a escala em um Web Worker; sem suporte a Worker, roda na própria página (mesmo resultado). */
export function runEngine(input: GenerationInput): Promise<GenerationResult> {
  if (typeof Worker === 'undefined') return Promise.resolve(generateSchedule(input))
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      worker.terminate()
      if (event.data.ok) resolve(event.data.result)
      else reject(new Error(event.data.error))
    }
    worker.onerror = (event) => {
      worker.terminate()
      reject(new Error(event.message || 'Falha ao executar o gerador de escalas.'))
    }
    worker.postMessage(input)
  })
}
