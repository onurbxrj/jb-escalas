import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { Skeleton } from '@/components/ui'

export type PreviewZoom = 'page-width' | number

/**
 * Pré-visualização do PDF EXATO que será baixado: renderiza cada página em canvas (pdf.js).
 * Não depende do leitor de PDF do navegador (que não existe no celular).
 */
export function PdfPreview({ data, zoom, onError }: { data: ArrayBuffer; zoom: PreviewZoom; onError?: (m: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [width, setWidth] = useState(0)
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])

  // carrega o documento
  useEffect(() => {
    let alive = true
    let loading: { destroy: () => Promise<void> } | null = null
    setPdf(null)
    ;(async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
        if (!alive) return // cancelado durante o import: não abrir um documento que ninguém encerraria
        pdfjs.GlobalWorkerOptions.workerSrc = worker
        const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) })
        loading = task
        const doc = await task.promise
        if (alive) setPdf(doc)
      } catch (e) {
        if (alive) onError?.(e instanceof Error ? e.message : 'Falha ao abrir o PDF.')
      }
    })()
    return () => {
      alive = false
      void loading?.destroy()
    }
  }, [data, onError])

  // acompanha a largura disponível
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // desenha as páginas
  useEffect(() => {
    if (!pdf || !width) return
    let cancelled = false
    const tasks: RenderTask[] = []
    ;(async () => {
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        const cssScale = zoom === 'page-width' ? Math.max(0.2, (width - 24) / base.width) : (zoom / 100) * (96 / 72)
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale: cssScale * dpr })
        const canvas = canvases.current[n - 1]
        if (!canvas) continue
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        canvas.style.width = `${Math.floor(viewport.width / dpr)}px`
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`
        const ctx = canvas.getContext('2d')
        if (!ctx) continue
        const task = page.render({ canvasContext: ctx, canvas, viewport })
        tasks.push(task)
        await task.promise.catch(() => undefined)
      }
    })()
    return () => {
      cancelled = true
      tasks.forEach((t) => t.cancel())
    }
  }, [pdf, width, zoom])

  return (
    <div ref={wrap} className="w-full" data-testid="pdf-pages">
      {!pdf && <Skeleton className="mx-auto h-96 w-full max-w-3xl" />}
      {pdf && (
        <ol className="flex flex-col items-center gap-4" aria-label={`Páginas do documento (${pdf.numPages})`}>
          {Array.from({ length: pdf.numPages }, (_, i) => (
            <li key={i} className="shadow-overlay">
              <canvas ref={(el) => { canvases.current[i] = el }} role="img" aria-label={`Página ${i + 1} de ${pdf.numPages}`} className="block bg-white" />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
