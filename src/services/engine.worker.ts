/// <reference lib="webworker" />
// Executa o motor fora da thread da página: a tela não congela durante a geração.
import { generateSchedule } from '@/domain/scheduling/engine'
import type { GenerationInput } from '@/domain/scheduling/types'

const worker = self as unknown as DedicatedWorkerGlobalScope

worker.onmessage = (event: MessageEvent<GenerationInput>) => {
  try {
    worker.postMessage({ ok: true, result: generateSchedule(event.data) })
  } catch (error) {
    worker.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}
