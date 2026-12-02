import { Copy, Download, FileSpreadsheet, FileText, Image as ImageIcon, Printer, Share2 } from 'lucide-react'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Field, Input, Modal, Select, Skeleton, useToast } from '@/components/ui'
import { buildDocument, filterDataset } from '@/domain/export/build'
import type { ExportDataset, ExportFormat, ExportModelId, ExportOptions } from '@/domain/export/types'
import { buildWhatsAppText } from '@/domain/export/whatsapp'
import { statusUpper } from '@/domain/scheduling/labels'
import { friendlyError } from '@/lib/supabase'
import { printBlob, saveBlob, saveBlobs } from '@/services/export/download'
import { PdfPreview } from './PdfPreview'

const MODELS: { id: ExportModelId; title: string; hint: string }[] = [
  { id: 'semanal', title: 'Escala semanal', hint: 'Comunicação rápida com a equipe' },
  { id: 'mensal', title: 'Escala mensal', hint: 'Organização do setor e folgas' },
  { id: 'detalhado', title: 'Escala detalhada', hint: 'RH e gestores: horários e jornadas' },
  { id: 'individual', title: 'Escala individual', hint: 'Uma folha por funcionário' },
  { id: 'gerencial', title: 'Relatório gerencial', hint: 'Diretoria: cobertura e déficits' },
]

const FORMATS: { id: ExportFormat; label: string; icon: typeof FileText }[] = [
  { id: 'pdf', label: 'PDF', icon: FileText },
  { id: 'xlsx', label: 'Excel', icon: FileSpreadsheet },
  { id: 'png', label: 'Imagem', icon: ImageIcon },
  { id: 'print', label: 'Imprimir', icon: Printer },
  { id: 'whatsapp', label: 'WhatsApp', icon: Share2 },
]

/** A imagem precisa ser legível no celular: no máximo 8 dias por bloco e o mensal em retrato. */
const docFor = (ds: ExportDataset, o: ExportOptions) =>
  buildDocument(ds, o.format === 'png' ? { ...o, maxDayColumns: 8, orientation: o.model === 'mensal' ? 'portrait' : o.orientation } : o)

type Preview =
  | { kind: 'loading' }
  | { kind: 'empty'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'pdf'; bytes: ArrayBuffer; pages: number }
  | { kind: 'png'; images: { url: string; name: string }[] }
  | { kind: 'xlsx'; sheets: { name: string; rows: number }[]; table: string[][] }
  | { kind: 'text'; text: string }

export function ExportDialog({
  open,
  onClose,
  dataset,
  initialModel = 'semanal',
}: {
  open: boolean
  onClose: () => void
  dataset: ExportDataset
  initialModel?: ExportModelId
}) {
  const toast = useToast()
  const [opts, setOpts] = useState<ExportOptions>({
    model: initialModel,
    format: 'pdf',
    paper: 'a4',
    orientation: 'landscape',
    department: 'all',
    employeeIds: [],
    showBreaks: false,
    showTotals: true,
    groupByDept: true,
    showLogo: true,
    from: dataset.scheduleStart,
    to: dataset.scheduleEnd,
  })
  const [preview, setPreview] = useState<Preview>({ kind: 'loading' })
  // identidade estável: uma função nova a cada render recarregaria o PDF inteiro
  const onPdfError = useCallback((message: string) => setPreview({ kind: 'error', message }), [])
  const [zoom, setZoom] = useState('page-width')
  const [busy, setBusy] = useState(false)
  const urls = useRef<string[]>([])
  const deferred = useDeferredValue(opts)

  const set = <K extends keyof ExportOptions>(k: K, v: ExportOptions[K]) => setOpts((o) => ({ ...o, [k]: v }))
  const departments = useMemo(() => [...new Set(dataset.employees.map((e) => e.department))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [dataset.employees])
  const poolForSelection = dataset.employees.filter((e) => opts.department === 'all' || e.department === opts.department).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const filtered = useMemo(() => filterDataset(dataset, deferred), [dataset, deferred])
  const dateErr = opts.from > opts.to ? 'A data final deve ser igual ou posterior à inicial.' : undefined

  const pdfLike = opts.format === 'pdf' || opts.format === 'print'
  const individual = opts.model === 'individual'
  const managerial = opts.model === 'gerencial'

  // gera a pré-visualização (mesma origem dos arquivos exportados)
  useEffect(() => {
    if (!open) return
    let alive = true
    const free = () => {
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current = []
    }
    free()
    if (opts.from > opts.to) return void setPreview({ kind: 'empty', message: 'Corrija o período.' })
    if (filtered.employees.length === 0) return void setPreview({ kind: 'empty', message: 'Nenhum funcionário corresponde aos filtros escolhidos.' })
    setPreview({ kind: 'loading' })
    const o = deferred
    ;(async () => {
      try {
        if (o.format === 'whatsapp') {
          if (o.model === 'gerencial') return alive && setPreview({ kind: 'empty', message: 'O relatório gerencial não é enviado por WhatsApp. Escolha PDF ou Excel.' })
          return alive && setPreview({ kind: 'text', text: buildWhatsAppText(dataset, o) })
        }
        if (o.format === 'xlsx') {
          const { buildWorkbook } = await import('@/services/export/xlsx')
          const wb = await buildWorkbook(dataset, o)
          const ws = wb.getWorksheet('Escala')
          const table: string[][] = []
          const cols = Math.min(ws?.columnCount ?? 0, 11)
          for (let r = 5; r <= Math.min(ws?.rowCount ?? 0, 5 + 14); r++) {
            table.push(Array.from({ length: cols }, (_, c) => {
              const v = ws?.getRow(r).getCell(c + 1).value
              if (v instanceof Date) return `${String(v.getUTCDate()).padStart(2, '0')}/${String(v.getUTCMonth() + 1).padStart(2, '0')}`
              if (v && typeof v === 'object' && 'result' in v) return String((v as { result?: number }).result ?? '')
              return v == null ? '' : String(v)
            }))
          }
          return alive && setPreview({ kind: 'xlsx', sheets: wb.worksheets.map((w) => ({ name: w.name, rows: w.rowCount })), table })
        }
        const doc = docFor(dataset, o)
        if (o.format === 'png') {
          const { renderPng } = await import('@/services/export/png')
          const pages = await renderPng(doc)
          const images = pages.map((p) => ({ name: p.name, url: URL.createObjectURL(p.blob) }))
          if (!alive) return images.forEach((i) => URL.revokeObjectURL(i.url))
          urls.current = images.map((i) => i.url)
          return setPreview({ kind: 'png', images })
        }
        const { renderPdf } = await import('@/services/export/pdf')
        const res = renderPdf(doc)
        if (!alive) return
        setPreview({ kind: 'pdf', bytes: res.doc.output('arraybuffer'), pages: res.pages })
      } catch (e) {
        if (alive) setPreview({ kind: 'error', message: friendlyError(e) })
      }
    })()
    return () => {
      alive = false
    }
  }, [open, deferred, dataset, filtered.employees.length, opts.from, opts.to])

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  async function run() {
    if (busy) return
    setBusy(true)
    try {
      const o = opts
      if (o.format === 'whatsapp') {
        const text = buildWhatsAppText(dataset, o)
        await navigator.clipboard.writeText(text)
        toast.success('Texto copiado', 'Cole na conversa do WhatsApp.')
      } else if (o.format === 'xlsx') {
        const { buildWorkbook, workbookToBlob } = await import('@/services/export/xlsx')
        const doc = buildDocument(dataset, o)
        saveBlob(await workbookToBlob(await buildWorkbook(dataset, o)), `${doc.fileBase}.xlsx`)
        toast.success('Excel gerado', 'Arquivo com as abas Escala, Detalhado, Resumo e Cobertura.')
      } else if (o.format === 'png') {
        const { renderPng } = await import('@/services/export/png')
        const pages = await renderPng(docFor(dataset, o))
        await saveBlobs(pages)
        toast.success(pages.length > 1 ? `${pages.length} imagens geradas` : 'Imagem gerada')
      } else {
        const { renderPdf } = await import('@/services/export/pdf')
        const doc = buildDocument(dataset, o)
        const res = renderPdf(doc)
        const blob = res.doc.output('blob')
        if (o.format === 'print') {
          await printBlob(blob)
          toast.info('Enviado para impressão', 'Confira a janela de impressão do navegador.')
        } else {
          saveBlob(blob, `${doc.fileBase}.pdf`)
          toast.success('PDF gerado', `${res.pages} página${res.pages > 1 ? 's' : ''}.`)
        }
      }
    } catch (e) {
      toast.error('Não foi possível exportar', friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const actionLabel = { pdf: 'Baixar PDF', xlsx: 'Baixar Excel', png: 'Baixar imagem', print: 'Imprimir', whatsapp: 'Copiar texto' }[opts.format]
  const ActionIcon = opts.format === 'whatsapp' ? Copy : opts.format === 'print' ? Printer : Download
  const allSelected = opts.employeeIds.length === 0

  return (
    <Modal open={open} title="Exportar escala" onClose={onClose} wide="xl">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* opções */}
        <div className="space-y-4 lg:max-h-[72vh] lg:overflow-y-auto lg:pr-2">
          <fieldset>
            <legend className="mb-2 text-body font-semibold">Modelo</legend>
            <div className="space-y-1.5">
              {MODELS.map((m) => (
                <label key={m.id} className={`flex cursor-pointer items-start gap-2 rounded-control border p-2 ${opts.model === m.id ? 'border-ink bg-brand-soft' : 'border-line hover:bg-surface'}`}>
                  <input type="radio" name="modelo" className="mt-1 accent-ink" checked={opts.model === m.id} onChange={() => setOpts((o) => ({ ...o, model: m.id, format: m.id === 'gerencial' && o.format === 'whatsapp' ? 'pdf' : o.format }))} />
                  <span>
                    <span className="block text-body font-medium">{m.title}</span>
                    <span className="block text-caption text-muted-strong">{m.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-2 text-body font-semibold">Formato</legend>
            <div className="grid grid-cols-3 gap-1 sm:grid-cols-5" role="group" aria-label="Formato do arquivo">
              {FORMATS.map(({ id, label, icon: Icon }) => (
                <button key={id} type="button" aria-pressed={opts.format === id} disabled={id === 'whatsapp' && managerial} onClick={() => set('format', id)} className={`flex flex-col items-center gap-1 rounded-control border px-1 py-2 text-caption disabled:opacity-40 ${opts.format === id ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:bg-surface'}`}>
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>
          </fieldset>

          {pdfLike && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Papel">{(id) => <Select id={id} value={opts.paper} onChange={(e) => set('paper', e.target.value as ExportOptions['paper'])}><option value="a4">A4</option><option value="a3">A3</option></Select>}</Field>
              <Field label="Orientação">{(id) => <Select id={id} value={opts.orientation} onChange={(e) => set('orientation', e.target.value as ExportOptions['orientation'])}><option value="landscape">Paisagem</option><option value="portrait">Retrato</option></Select>}</Field>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Field label="De" error={dateErr}>{(id) => <Input id={id} type="date" min={dataset.scheduleStart} max={dataset.scheduleEnd} value={opts.from} onChange={(e) => set('from', e.target.value)} />}</Field>
            <Field label="Até">{(id) => <Input id={id} type="date" min={dataset.scheduleStart} max={dataset.scheduleEnd} value={opts.to} onChange={(e) => set('to', e.target.value)} />}</Field>
          </div>

          <Field label="Setor">
            {(id) => (
              <Select id={id} value={opts.department} onChange={(e) => setOpts((o) => ({ ...o, department: e.target.value, employeeIds: [] }))}>
                <option value="all">Todos os setores</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            )}
          </Field>

          {!managerial && (
            <fieldset>
              <legend className="mb-1 text-body font-semibold">Funcionários {individual && <span className="font-normal text-muted-strong">(uma folha para cada)</span>}</legend>
              <Checkbox label={`Todos (${poolForSelection.length})`} checked={allSelected} onChange={(e) => set('employeeIds', e.target.checked ? [] : poolForSelection.map((p) => p.id))} />
              <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto rounded-control border border-line p-2">
                {poolForSelection.map((p) => {
                  const checked = allSelected || opts.employeeIds.includes(p.id)
                  return (
                    <Checkbox
                      key={p.id}
                      label={p.name}
                      checked={checked}
                      onChange={(e) => {
                        const base = allSelected ? poolForSelection.map((x) => x.id) : opts.employeeIds
                        const next = e.target.checked ? [...new Set([...base, p.id])] : base.filter((x) => x !== p.id)
                        set('employeeIds', next.length === poolForSelection.length ? [] : next)
                      }}
                    />
                  )
                })}
              </div>
            </fieldset>
          )}

          <fieldset className="space-y-1">
            <legend className="mb-1 text-body font-semibold">Informações</legend>
            {!managerial && <Checkbox label="Incluir horário de intervalo" checked={opts.showBreaks} onChange={(e) => set('showBreaks', e.target.checked)} />}
            {!managerial && <Checkbox label="Incluir totais de horas" checked={opts.showTotals} onChange={(e) => set('showTotals', e.target.checked)} />}
            {!managerial && <Checkbox label="Agrupar por setor" checked={opts.groupByDept} onChange={(e) => set('groupByDept', e.target.checked)} />}
            <Checkbox label="Incluir logotipo" checked={opts.showLogo} onChange={(e) => set('showLogo', e.target.checked)} />
          </fieldset>
        </div>

        {/* pré-visualização */}
        <div className="flex min-h-[420px] flex-col gap-3">
          {dataset.status !== 'aprovada' && <Alert tone="warn">Esta escala ainda não está aprovada: o documento sairá identificado como <strong>{statusUpper(dataset.status)}</strong>.</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-2 text-body">
            <span className="font-semibold">Pré-visualização</span>
            <span className="flex items-center gap-3 text-muted-strong">
              {preview.kind === 'pdf' && <span aria-live="polite">{preview.pages} página{preview.pages > 1 ? 's' : ''} · {opts.paper.toUpperCase()} {opts.orientation === 'landscape' ? 'paisagem' : 'retrato'}</span>}
              {preview.kind === 'png' && <span aria-live="polite">{preview.images.length} imagem{preview.images.length > 1 ? 'ns' : ''}</span>}
              <span>{filtered.employees.length} funcionário{filtered.employees.length === 1 ? '' : 's'}</span>
              {(preview.kind === 'pdf' || preview.kind === 'png') && (
                <label className="flex items-center gap-1">
                  Zoom
                  <Select aria-label="Zoom da pré-visualização" className="w-auto! py-1" value={zoom} onChange={(e) => setZoom(e.target.value)}>
                    <option value="page-width">Largura da página</option>
                    <option value="75">75%</option>
                    <option value="100">100%</option>
                    <option value="125">125%</option>
                    <option value="150">150%</option>
                  </Select>
                </label>
              )}
            </span>
          </div>

          <div className="min-h-[420px] flex-1 overflow-auto rounded-card border border-line bg-surface-2 p-2" data-testid="export-preview">
            {preview.kind === 'loading' && <div role="status" aria-label="Gerando pré-visualização" className="space-y-2 p-2"><Skeleton className="h-16" /><Skeleton className="h-64" /></div>}
            {preview.kind === 'empty' && <p className="p-6 text-center text-body text-muted-strong">{preview.message}</p>}
            {preview.kind === 'error' && <Alert tone="danger" title="Não foi possível gerar a pré-visualização">{preview.message}</Alert>}
            {preview.kind === 'pdf' && (
              <PdfPreview data={preview.bytes} zoom={zoom === 'page-width' ? 'page-width' : Number(zoom)} onError={onPdfError} />
            )}
            {preview.kind === 'png' && (
              <div className="space-y-3">
                {preview.images.map((i, k) => (
                  <figure key={i.url} className="mx-auto" style={{ width: zoom === 'page-width' ? '100%' : `${Number(zoom)}%` }}>
                    <img src={i.url} alt={`Imagem ${k + 1} de ${preview.images.length} da escala`} className="w-full rounded-control border border-line bg-white" data-testid="png-preview" />
                    <figcaption className="mt-1 text-center text-caption text-muted-strong">{i.name}</figcaption>
                  </figure>
                ))}
              </div>
            )}
            {preview.kind === 'xlsx' && (
              <div className="space-y-2 p-1">
                <p className="text-body text-muted-strong">Abas do arquivo: {preview.sheets.map((s) => `${s.name} (${s.rows} linhas)`).join(' · ')}. A aba “Escala” tem cabeçalho e nomes congelados, filtros e cores condicionais.</p>
                <div className="overflow-x-auto rounded-control border border-line bg-white">
                  <table className="w-full text-caption">
                    <tbody>
                      {preview.table.map((r, i) => (
                        <tr key={i} className={i === 0 ? 'bg-surface font-semibold' : ''}>
                          {r.map((c, j) => <td key={j} className="whitespace-nowrap border-b border-line px-2 py-1">{c}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {preview.kind === 'text' && <pre className="whitespace-pre-wrap rounded-control bg-white p-3 text-body" data-testid="whatsapp-preview">{preview.text}</pre>}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 -mx-6 mt-6 -mb-6 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-white px-6 py-4">
        <Button onClick={onClose}>Fechar</Button>
        <Button variant="primary" loading={busy} disabled={preview.kind === 'empty' || preview.kind === 'error' || !!dateErr} onClick={() => void run()}>
          <ActionIcon className="size-4" aria-hidden /> {actionLabel}
        </Button>
      </div>
    </Modal>
  )
}
