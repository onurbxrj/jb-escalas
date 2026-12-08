import { ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ActionBar, Alert, Button, Card, EmptyState, ErrorBox, Field, IconButton, PageHeader, Select, TableSkeleton, tableCls, useToast } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { getStore, listCoverage, listStoreHours, replaceCoverage } from '@/services/db'

interface PostRow {
  key: string
  department_id: string
  job_role_id: string | null
  shift_id: string
  counts: number[]
}

const keyOf = (d: string, r: string | null, s: string) => `${d}|${r ?? ''}|${s}`

export function CoveragePage() {
  const { id = '' } = useParams()
  const lookups = useLookups()
  const q = useAsync(async () => ({ store: await getStore(id), coverage: await listCoverage(id), hours: await listStoreHours(id) }), [id])
  const [rows, setRows] = useState<PostRow[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const toast = useToast()
  const [newPost, setNewPost] = useState({ department_id: '', job_role_id: '', shift_id: '' })
  const [copy, setCopy] = useState({ from: '0', to: '1' })

  useEffect(() => {
    if (!q.data) return
    const m = new Map<string, PostRow>()
    for (const c of q.data.coverage) {
      const k = keyOf(c.department_id, c.job_role_id, c.shift_id)
      const row = m.get(k) ?? { key: k, department_id: c.department_id, job_role_id: c.job_role_id, shift_id: c.shift_id, counts: Array(7).fill(0) as number[] }
      row.counts[c.weekday] = c.min_count
      m.set(k, row)
    }
    setRows([...m.values()])
    setDirty(false)
  }, [q.data])

  // aviso do navegador ao sair com alterações não salvas
  useEffect(() => {
    if (!dirty) return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [dirty])

  if (q.loading || lookups.loading) return <TableSkeleton rows={4} cols={9} />
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Loja não encontrada.'} onRetry={() => void q.reload()} />

  const shifts = lookups.shifts.filter((s) => s.store_id === id && s.active)
  const dn = (x: string) => lookups.departments.find((d) => d.id === x)?.name ?? '—'
  const rn = (x: string | null) => (x ? (lookups.roles.find((r) => r.id === x)?.name ?? '—') : 'Qualquer função')
  const sn = (x: string) => shifts.find((s) => s.id === x)?.name ?? lookups.shifts.find((s) => s.id === x)?.name ?? '—'
  const change = (fn: (r: PostRow[]) => PostRow[]) => { setRows(fn); setDirty(true); setSaved(false) }
  // dia em que a loja fecha: não aceita cobertura (o gerador ignora) e salva zero
  const closed = new Set(q.data.hours.filter((h) => !h.is_open).map((h) => h.weekday))
  const totals = WEEKDAY_LABELS.map((_, wd) => (closed.has(wd) ? 0 : rows.reduce((s, r) => s + (r.counts[wd] ?? 0), 0)))
  const leftover = [...closed].sort().filter((wd) => (q.data?.coverage ?? []).some((c) => c.weekday === wd && c.min_count > 0))

  return (
    <div className="space-y-4">
      <PageHeader icon={ShieldCheck} title={`Cobertura mínima — ${q.data.store.name}`} subtitle="Quantos funcionários são necessários por dia, setor, função e turno." actions={<Link to={`/lojas/${id}`} className="text-body underline">Voltar à loja</Link>} />
      <PageHelp topic="cobertura" />

      <Card>
        <h2 className="mb-2 font-semibold">Adicionar posto</h2>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-4">
          <Field label="Setor" required>{(fid) => (
            <Select id={fid} value={newPost.department_id} onChange={(e) => setNewPost({ ...newPost, department_id: e.target.value, job_role_id: '' })}>
              <option value="">Selecione…</option>
              {lookups.departments.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>)}
          </Field>
          <Field label="Função (opcional)">{(fid) => (
            <Select id={fid} value={newPost.job_role_id} onChange={(e) => setNewPost({ ...newPost, job_role_id: e.target.value })}>
              <option value="">Qualquer função</option>
              {lookups.roles.filter((r) => r.active && (!r.department_id || r.department_id === newPost.department_id)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>)}
          </Field>
          <Field label="Turno" required hint={shifts.length === 0 ? 'Cadastre turnos para esta loja.' : undefined}>{(fid) => (
            <Select id={fid} value={newPost.shift_id} onChange={(e) => setNewPost({ ...newPost, shift_id: e.target.value })}>
              <option value="">Selecione…</option>
              {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>)}
          </Field>
          <Button
            disabled={!newPost.department_id || !newPost.shift_id}
            onClick={() => {
              const k = keyOf(newPost.department_id, newPost.job_role_id || null, newPost.shift_id)
              if (rows.some((r) => r.key === k)) return toast.warn('Este posto já está na lista', 'Ajuste as quantidades na linha dele.')
              change((r) => [...r, { key: k, department_id: newPost.department_id, job_role_id: newPost.job_role_id || null, shift_id: newPost.shift_id, counts: Array(7).fill(0) as number[] }])
            }}
          >Adicionar</Button>
        </div>
      </Card>

      {leftover.length > 0 && (
        <Alert tone="warn" title="Cobertura em dia em que a loja fecha">
          A loja fecha em {leftover.map((wd) => WEEKDAY_LABELS[wd]).join(', ')}, mas há cobertura cadastrada nesse dia. Ela é ignorada ao gerar a escala. Salve a cobertura para limpar.
        </Alert>
      )}

      {rows.length === 0 ? (
        <EmptyState title="Nenhum posto configurado">Escolha setor e turno acima, clique em Adicionar e informe quantas pessoas são necessárias por dia. Sem isso, o gerador não sabe quem falta.</EmptyState>
      ) : (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead>
              <tr>
                <th className={tableCls.th}>Setor / Função / Turno</th>
                {WEEKDAY_LABELS.map((d, wd) => (
                  <th key={d} className={`${tableCls.th} text-center`}>
                    {d.slice(0, 3)}
                    {closed.has(wd) && <div className="text-caption font-normal text-muted">Fechada</div>}
                  </th>
                ))}
                <th className={tableCls.th}><span className="sr-only">Remover</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className={tableCls.td}>
                    <div className="font-medium">{dn(r.department_id)} · {sn(r.shift_id)}</div>
                    <div className="text-caption text-muted">{rn(r.job_role_id)}</div>
                  </td>
                  {r.counts.map((n, wd) => (
                    <td key={wd} className={`${tableCls.td} text-center`}>
                      {closed.has(wd) ? <span className="text-muted" title="A loja fecha neste dia">—</span> : <input
                        type="number" min={0} value={n}
                        aria-label={`${dn(r.department_id)} ${sn(r.shift_id)} ${WEEKDAY_LABELS[wd]}`}
                        className="min-h-10 w-14 rounded-control border border-line-strong px-1 text-center"
                        onChange={(e) => change((all) => all.map((x) => x.key === r.key ? { ...x, counts: x.counts.map((c, i) => i === wd ? Math.max(0, Math.floor(Number(e.target.value) || 0)) : c) } : x))}
                      />}
                    </td>
                  ))}
                  <td className={tableCls.td}>
                    <IconButton label={`Remover posto ${dn(r.department_id)} ${sn(r.shift_id)}`} className="text-danger-fg" onClick={() => change((all) => all.filter((x) => x.key !== r.key))}><Trash2 className="size-4" aria-hidden /></IconButton>
                  </td>
                </tr>
              ))}
              <tr className="bg-surface font-semibold">
                <td className={tableCls.td}>Total por dia</td>
                {totals.map((t, i) => <td key={i} className={`${tableCls.td} text-center`}>{t}</td>)}
                <td className={tableCls.td} />
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Duplicar um dia para outro</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Copiar de">{(fid) => <Select id={fid} value={copy.from} onChange={(e) => setCopy({ ...copy, from: e.target.value })}>{WEEKDAY_LABELS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select>}</Field>
          <Field label="Para">{(fid) => <Select id={fid} value={copy.to} onChange={(e) => setCopy({ ...copy, to: e.target.value })}>{WEEKDAY_LABELS.map((d, i) => <option key={d} value={i} disabled={closed.has(i)}>{d}{closed.has(i) ? ' (fechada)' : ''}</option>)}</Select>}</Field>
          <Button disabled={copy.from === copy.to || closed.has(Number(copy.to))} onClick={() => change((all) => all.map((r) => ({ ...r, counts: r.counts.map((c, i) => (i === Number(copy.to) ? (r.counts[Number(copy.from)] ?? 0) : c)) })))}>Duplicar</Button>
        </div>
      </Card>

      {error && <ErrorBox message={error} />}
      <ActionBar>
        <span role="status" className={`text-body ${dirty ? 'font-semibold text-warn-fg' : 'text-success-fg'}`}>{dirty ? 'Há alterações não salvas.' : saved ? 'Cobertura salva.' : ''}</span>
        <Button
          variant="primary" loading={saving} disabled={!dirty && leftover.length === 0}
          onClick={async () => {
            setSaving(true); setError(null)
            try {
              await replaceCoverage(id, rows.flatMap((r) => r.counts.map((n, weekday) => ({ weekday, department_id: r.department_id, job_role_id: r.job_role_id, shift_id: r.shift_id, min_count: closed.has(weekday) ? 0 : n }))))
              setSaved(true); setDirty(false)
              await q.reload()
            } catch (e) { setError(friendlyError(e)) } finally { setSaving(false) }
          }}
        >Salvar cobertura</Button>
      </ActionBar>
    </div>
  )
}
