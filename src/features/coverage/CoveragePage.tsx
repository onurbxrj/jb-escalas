import { ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, Card, ErrorBox, Field, PageHeader, Select, TableSkeleton, tableCls } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { PageHelp } from '@/features/help/PageHelp'
import { useAsync } from '@/hooks/useAsync'
import { useLookups } from '@/hooks/useLookups'
import { friendlyError } from '@/lib/supabase'
import { getStore, listCoverage, replaceCoverage } from '@/services/db'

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
  const q = useAsync(async () => ({ store: await getStore(id), coverage: await listCoverage(id) }), [id])
  const [rows, setRows] = useState<PostRow[]>([])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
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

  if (q.loading || lookups.loading) return <TableSkeleton rows={4} cols={9} />
  if (q.error || !q.data) return <ErrorBox message={q.error ?? 'Loja não encontrada.'} onRetry={() => void q.reload()} />

  const shifts = lookups.shifts.filter((s) => s.store_id === id && s.active)
  const dn = (x: string) => lookups.departments.find((d) => d.id === x)?.name ?? '—'
  const rn = (x: string | null) => (x ? (lookups.roles.find((r) => r.id === x)?.name ?? '—') : 'Qualquer função')
  const sn = (x: string) => shifts.find((s) => s.id === x)?.name ?? lookups.shifts.find((s) => s.id === x)?.name ?? '—'
  const change = (fn: (r: PostRow[]) => PostRow[]) => { setRows(fn); setDirty(true); setSaved(false) }
  const totals = WEEKDAY_LABELS.map((_, wd) => rows.reduce((s, r) => s + (r.counts[wd] ?? 0), 0))

  return (
    <div className="space-y-4">
      <PageHeader icon={ShieldCheck} title={`Cobertura mínima — ${q.data.store.name}`} subtitle="Quantos funcionários são necessários por dia, setor, função e turno." actions={<Link to={`/lojas/${id}`} className="text-sm underline">Voltar à loja</Link>} />
      <PageHelp topic="cobertura" />

      <Card>
        <h2 className="mb-2 font-semibold">Adicionar posto</h2>
        <div className="grid items-end gap-3 sm:grid-cols-4">
          <Field label="Setor">{(fid) => (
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
          <Field label="Turno" hint={shifts.length === 0 ? 'Cadastre turnos para esta loja.' : undefined}>{(fid) => (
            <Select id={fid} value={newPost.shift_id} onChange={(e) => setNewPost({ ...newPost, shift_id: e.target.value })}>
              <option value="">Selecione…</option>
              {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>)}
          </Field>
          <Button
            disabled={!newPost.department_id || !newPost.shift_id}
            onClick={() => {
              const k = keyOf(newPost.department_id, newPost.job_role_id || null, newPost.shift_id)
              if (rows.some((r) => r.key === k)) return
              change((r) => [...r, { key: k, department_id: newPost.department_id, job_role_id: newPost.job_role_id || null, shift_id: newPost.shift_id, counts: Array(7).fill(0) as number[] }])
            }}
          >Adicionar</Button>
        </div>
      </Card>

      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nenhum posto configurado. Adicione um posto acima e informe as quantidades por dia.</p>
      ) : (
        <div className={tableCls.wrap}>
          <table className={tableCls.table}>
            <thead>
              <tr>
                <th className={tableCls.th}>Setor / Função / Turno</th>
                {WEEKDAY_LABELS.map((d) => <th key={d} className={`${tableCls.th} text-center`}>{d.slice(0, 3)}</th>)}
                <th className={tableCls.th}><span className="sr-only">Remover</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className={tableCls.td}>
                    <div className="font-medium">{dn(r.department_id)} · {sn(r.shift_id)}</div>
                    <div className="text-xs text-muted">{rn(r.job_role_id)}</div>
                  </td>
                  {r.counts.map((n, wd) => (
                    <td key={wd} className={`${tableCls.td} text-center`}>
                      <input
                        type="number" min={0} value={n}
                        aria-label={`${dn(r.department_id)} ${sn(r.shift_id)} ${WEEKDAY_LABELS[wd]}`}
                        className="w-14 rounded border border-line-strong px-1 py-1 text-center"
                        onChange={(e) => change((all) => all.map((x) => x.key === r.key ? { ...x, counts: x.counts.map((c, i) => i === wd ? Math.max(0, Math.floor(Number(e.target.value) || 0)) : c) } : x))}
                      />
                    </td>
                  ))}
                  <td className={tableCls.td}>
                    <button aria-label="Remover posto" className="rounded p-1 text-danger-fg hover:bg-danger-soft" onClick={() => change((all) => all.filter((x) => x.key !== r.key))}><Trash2 className="size-4" /></button>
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
          <Field label="Para">{(fid) => <Select id={fid} value={copy.to} onChange={(e) => setCopy({ ...copy, to: e.target.value })}>{WEEKDAY_LABELS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select>}</Field>
          <Button disabled={copy.from === copy.to} onClick={() => change((all) => all.map((r) => ({ ...r, counts: r.counts.map((c, i) => (i === Number(copy.to) ? (r.counts[Number(copy.from)] ?? 0) : c)) })))}>Duplicar</Button>
        </div>
      </Card>

      {error && <ErrorBox message={error} />}
      {saved && <p role="status" className="text-sm text-success-fg">Cobertura salva.</p>}
      <div className="flex items-center gap-3">
        <Button
          variant="primary" loading={saving} disabled={!dirty}
          onClick={async () => {
            setSaving(true); setError(null)
            try {
              await replaceCoverage(id, rows.flatMap((r) => r.counts.map((min_count, weekday) => ({ weekday, department_id: r.department_id, job_role_id: r.job_role_id, shift_id: r.shift_id, min_count }))))
              setSaved(true); setDirty(false)
              await q.reload()
            } catch (e) { setError(friendlyError(e)) } finally { setSaving(false) }
          }}
        >Salvar cobertura</Button>
        {dirty && <span className="text-sm text-warn-fg">Há alterações não salvas.</span>}
      </div>
    </div>
  )
}
