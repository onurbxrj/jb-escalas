import { useMemo, useState } from 'react'
import { WEEKDAY_LABELS, weekdayMon0, dm } from '@/domain/calculations/dates'
import type { DateStr } from '@/domain/calculations/dates'
import { formatDuration, formatHHMM, parseHHMM } from '@/domain/calculations/time'
import type { Impact } from '@/domain/scheduling/insights'
import type { Entry } from '@/domain/scheduling/types'
import { Alert, Button, Checkbox, Drawer, Field, Input, Segmented, Select, Textarea } from '@/components/ui'

type Situation = 'trabalho' | 'folga' | 'indisponivel'

export interface ShiftOption {
  id: string
  name: string
  start: number
  end: number
  breakMinutes: number
}


export interface ApplyOptions {
  /** registra a indisponibilidade também no cadastro do funcionário */
  registerUnavailability: boolean
}

function Row({ label, before, after, bad }: { label: string; before: string; after: string; bad?: boolean }) {
  const same = before === after
  return (
    <div className="flex items-baseline justify-between gap-3 text-body">
      <dt className="text-muted-strong">{label}</dt>
      <dd className="num text-right">
        {same ? <span>{after}</span> : <><span className="text-muted line-through">{before}</span> <span aria-hidden>→</span> <span className={`font-semibold ${bad ? 'text-danger-fg' : ''}`}>{after}</span></>}
      </dd>
    </div>
  )
}

export function CellDrawer({
  open,
  employeeName,
  date,
  entry,
  shifts,
  others,
  preview,
  onApply,
  onSwap,
  moveDays,
  onMove,
  onRemove,
  onClose,
  posts = [],
}: {
  open: boolean
  employeeName: string
  date: DateStr
  entry: Entry
  shifts: ShiftOption[]
  /** funcionários com os quais é possível trocar o dia */
  others: { id: string; name: string }[]
  preview: (candidate: Entry) => Impact
  onApply: (e: Entry, o: ApplyOptions) => void
  onSwap: (otherId: string) => void
  /** dias da semana para onde o lançamento pode ser movido */
  moveDays: { date: DateStr; label: string }[]
  onMove: (date: DateStr) => void
  /** quando informado, a pessoa pode ser retirada da escala */
  onRemove?: () => void
  onClose: () => void
  /** postos que a pessoa pode ocupar (o 1º é o do cadastro); com mais de um, aparece "Função no dia" */
  posts?: { departmentId: string; jobRoleId: string; label: string }[]
}) {
  const initialKind: Situation = entry.kind === 'trabalho' ? 'trabalho' : entry.kind === 'indisponivel' ? 'indisponivel' : 'folga'
  const [kind, setKind] = useState<Situation>(initialKind)
  const first = shifts.find((s) => s.id === entry.shiftId) ?? shifts[0]
  const [shiftId, setShiftId] = useState(entry.shiftId ?? first?.id ?? '')
  const [start, setStart] = useState(entry.start !== undefined ? formatHHMM(entry.start) : first ? formatHHMM(first.start) : '')
  const [end, setEnd] = useState(entry.end !== undefined ? formatHHMM(entry.end) : first ? formatHHMM(first.end) : '')
  const [brk, setBrk] = useState(String(entry.breakMinutes ?? first?.breakMinutes ?? 60))
  const [note, setNote] = useState(entry.note ?? '')
  const [register, setRegister] = useState(true)
  const [other, setOther] = useState('')
  const [toDay, setToDay] = useState('')
  const initialPost = Math.max(0, posts.findIndex((p) => p.departmentId === entry.departmentId && p.jobRoleId === entry.jobRoleId))
  const [post, setPost] = useState(String(initialPost))

  function pickShift(id: string) {
    setShiftId(id)
    const s = shifts.find((x) => x.id === id)
    if (s) {
      setStart(formatHHMM(s.start))
      setEnd(formatHHMM(s.end))
      setBrk(String(s.breakMinutes))
    }
  }

  const built = useMemo((): { entry: Entry | null; error?: string } => {
    const base = { employeeId: entry.employeeId, date, note: note.trim() || undefined }
    if (kind === 'folga') return { entry: { ...base, kind: 'folga' } }
    if (kind === 'indisponivel') return { entry: { ...base, kind: 'indisponivel' } }
    try {
      const s = parseHHMM(start)
      const e = parseHHMM(end)
      if (e <= s) return { entry: null, error: 'A saída deve ser depois da entrada (turnos no mesmo dia).' }
      const b = Math.floor(Number(brk))
      if (!Number.isFinite(b) || b < 0) return { entry: null, error: 'Informe o intervalo em minutos.' }
      if (e - s - b <= 0) return { entry: null, error: 'O intervalo não pode ser maior que a jornada.' }
      // posto do dia só quando não é o do cadastro (índice 0)
      const chosen = Number(post) > 0 ? posts[Number(post)] : undefined
      const where = chosen ? { departmentId: chosen.departmentId, jobRoleId: chosen.jobRoleId } : {}
      return { entry: { ...base, kind: 'trabalho', shiftId, start: s, end: e, breakMinutes: b, ...where } }
    } catch {
      return { entry: null, error: 'Informe horários válidos.' }
    }
  }, [kind, start, end, brk, shiftId, note, entry.employeeId, date, post, posts])

  const impact = useMemo(() => (built.entry ? preview(built.entry) : null), [built.entry, preview])
  const changed = !!impact && (impact.hoursBefore !== impact.hoursAfter || impact.weekOffBefore !== impact.weekOffAfter || impact.coverageBefore.assigned !== impact.coverageAfter.assigned || impact.newConflicts.length > 0 || impact.resolvedConflicts.length > 0)

  return (
    <Drawer
      open={open}
      title={`${employeeName}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!built.entry} onClick={() => built.entry && onApply(built.entry, { registerUnavailability: kind === 'indisponivel' && register })}>
            Aplicar alteração
          </Button>
        </>
      }
    >
      <p className="text-body text-muted-strong">
        {WEEKDAY_LABELS[weekdayMon0(date)]}, {dm(date)}. As consequências são recalculadas a cada mudança.
      </p>

      <Field label="Situação do dia">
        {() => (
          <Segmented
            label="Situação do dia"
            value={kind}
            onChange={(v) => setKind(v)}
            options={[
              { value: 'trabalho', label: 'Trabalho' },
              { value: 'folga', label: 'Folga' },
              { value: 'indisponivel', label: 'Indisponível' },
            ]}
          />
        )}
      </Field>

      {kind === 'trabalho' && (
        <>
          <Field label="Turno">
            {(id) => (
              <Select id={id} value={shiftId} onChange={(e) => pickShift(e.target.value)}>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatHHMM(s.start)}–{formatHHMM(s.end)})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {posts.length > 1 && (
            <Field label="Função no dia" hint="O folguista pode cobrir outra função neste dia.">
              {(id) => (
                <Select id={id} value={post} onChange={(e) => setPost(e.target.value)}>
                  {posts.map((p, i) => (
                    <option key={`${p.departmentId}|${p.jobRoleId}`} value={String(i)}>
                      {p.label}
                      {i === 0 ? ' (cadastro)' : ''}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Field label="Entrada">{(id) => <Input id={id} type="time" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Saída">{(id) => <Input id={id} type="time" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
            <Field label="Intervalo (min)">{(id) => <Input id={id} type="number" min={0} value={brk} onChange={(e) => setBrk(e.target.value)} />}</Field>
          </div>
        </>
      )}
      {kind === 'indisponivel' && (
        <Checkbox checked={register} onChange={(e) => setRegister(e.target.checked)} label="Registrar também no cadastro do funcionário (valerá nas próximas escalas)" />
      )}
      {built.error && <Alert tone="danger">{built.error}</Alert>}

      <Field label="Observação operacional" hint="Sem dados médicos ou pessoais.">
        {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>

      <section aria-label="Consequências da alteração" className="space-y-2 rounded-control border border-line bg-surface p-3">
        <h3 className="font-semibold">Consequências</h3>
        {!impact ? (
          <p className="text-body text-muted-strong">Corrija os campos acima para ver o impacto.</p>
        ) : (
          <>
            <dl className="space-y-1">
              <Row label="Horas na semana" before={formatDuration(impact.hoursBefore)} after={formatDuration(impact.hoursAfter)} bad={impact.hoursAfter > impact.hoursBefore && impact.newConflicts.some((c) => c.code === 'HORAS_SEMANA')} />
              <Row label="Folgas na semana" before={String(impact.weekOffBefore)} after={String(impact.weekOffAfter)} />
              <Row
                label="Cobertura do dia"
                before={`${impact.coverageBefore.assigned}/${impact.coverageBefore.required}`}
                after={`${impact.coverageAfter.assigned}/${impact.coverageAfter.required}`}
                bad={impact.coverageAfter.missing > impact.coverageBefore.missing}
              />
            </dl>
            {impact.coverageAfter.missing > 0 && impact.coverageAfter.missing > impact.coverageBefore.missing && (
              <Alert tone="warn">O dia ficará com déficit de {impact.coverageAfter.missing} funcionário(s).</Alert>
            )}
            {impact.newConflicts.length > 0 && (
              <Alert tone="danger" title="Esta alteração cria conflitos">
                <ul className="list-disc pl-5">{impact.newConflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
              </Alert>
            )}
            {impact.resolvedConflicts.length > 0 && (
              <Alert tone="success" title="Esta alteração resolve conflitos">
                <ul className="list-disc pl-5">{impact.resolvedConflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
              </Alert>
            )}
            {impact.newConflicts.length === 0 && impact.resolvedConflicts.length === 0 && changed && <p className="text-body text-success-fg">Sem novos conflitos.</p>}
            {!changed && <p className="text-body text-muted-strong">Nenhuma mudança em relação ao valor atual.</p>}
          </>
        )}
      </section>

      {moveDays.length > 0 && (
        <section className="space-y-2 border-t border-line pt-3">
          <Field label="Mover para outro dia" hint="Os dois dias da semana trocam de lugar.">
            {(id) => (
              <div className="flex gap-2">
                <Select id={id} value={toDay} onChange={(e) => setToDay(e.target.value)}>
                  <option value="">Selecione…</option>
                  {moveDays.map((d) => <option key={d.date} value={d.date}>{d.label}</option>)}
                </Select>
                <Button disabled={!toDay} onClick={() => onMove(toDay)}>Mover</Button>
              </div>
            )}
          </Field>
        </section>
      )}
      <section className="space-y-2 border-t border-line pt-3">
        <Field label="Trocar este dia com outro funcionário" hint="A situação do dia (folga ou turno) é trocada entre os dois.">
          {(id) => (
            <div className="flex gap-2">
              <Select id={id} value={other} onChange={(e) => setOther(e.target.value)}>
                <option value="">Selecione…</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
              <Button disabled={!other} onClick={() => onSwap(other)}>Trocar</Button>
            </div>
          )}
        </Field>
      </section>
      {onRemove && (
        <section className="border-t border-line pt-3">
          <Button variant="danger" onClick={onRemove}>Retirar da escala</Button>
        </section>
      )}
    </Drawer>
  )
}
