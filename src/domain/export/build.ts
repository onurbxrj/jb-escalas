import { WEEKDAY_SHORT, addDays, eachDay, startOfWeek, weekdayMon0, dm, dmy } from '../calculations/dates'
import type { DateStr } from '../calculations/dates'
import { formatDuration, formatHHMM } from '../calculations/time'
import type { Entry } from '../scheduling/types'
import { statusUpper } from '../scheduling/labels'
import type {
  CellKind,
  DocCell,
  DocSection,
  DocTable,
  ExportDataset,
  ExportDocument,
  ExportOptions,
} from './types'

/* ---------- utilidades ---------- */
const WD_LONG = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']
export const PAPER_MM = { a4: { w: 210, h: 297 }, a3: { w: 297, h: 420 } } as const
export const MARGIN_MM = 10

export function netMinutes(e: Entry): number {
  return e.kind === 'trabalho' && e.start !== undefined && e.end !== undefined ? e.end - e.start - (e.breakMinutes ?? 0) : 0
}

const fmtBreak = (m: number) => (m % 60 === 0 ? `${m / 60}h` : m < 60 ? `${m}min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`)

type Emp = ExportDataset['employees'][number]

export interface Filtered {
  employees: Emp[]
  entries: Entry[]
  days: DateStr[]
}

/** Aplica setor, funcionários e período; ordena por setor (se agrupado) e nome. */
export function filterDataset(ds: ExportDataset, o: ExportOptions): Filtered {
  const ids = new Set(o.employeeIds)
  const employees = ds.employees
    .filter((e) => (o.department === 'all' || e.department === o.department) && (ids.size === 0 || ids.has(e.id)))
    .sort(
      (a, b) =>
        (o.groupByDept || o.model === 'gerencial' ? a.department.localeCompare(b.department, 'pt-BR') : 0) ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
  const keep = new Set(employees.map((e) => e.id))
  const entries = ds.entries.filter((e) => keep.has(e.employeeId) && e.date >= o.from && e.date <= o.to)
  return { employees, entries, days: eachDay(o.from, o.to) }
}

function entryIndex(entries: Entry[]) {
  const m = new Map<string, Entry>()
  for (const e of entries) m.set(`${e.employeeId}|${e.date}`, e)
  return (id: string, d: DateStr) => m.get(`${id}|${d}`)
}

/** Texto e tipo de célula para um dia. */
function dayCell(e: Entry | undefined, o: ExportOptions, roles?: Record<string, string>): DocCell {
  if (!e) return { text: '', kind: 'empty', align: 'center' }
  switch (e.kind) {
    case 'trabalho': {
      const time = e.start !== undefined && e.end !== undefined ? `${formatHHMM(e.start)}–${formatHHMM(e.end)}` : 'Trabalho'
      // função do dia (folguista em outra função); a pessoa continua no grupo do cadastro
      const post = e.jobRoleId ? (roles?.[e.jobRoleId] ?? 'Outra função') : undefined
      const brk = o.showBreaks && (e.breakMinutes ?? 0) > 0 ? `Int. ${fmtBreak(e.breakMinutes ?? 0)}` : undefined
      const sub = [post, brk].filter(Boolean).join(' · ') || undefined
      return { text: time, sub, kind: 'work', align: 'center' }
    }
    case 'folga':
      return { text: 'FOLGA', kind: 'off', bold: true, align: 'center' }
    case 'ferias':
      return { text: 'FÉRIAS', kind: 'vacation', bold: true, align: 'center' }
    case 'afastamento':
      return { text: 'AFASTAMENTO', kind: 'leave', bold: true, align: 'center' }
    case 'indisponivel':
      return { text: 'INDISPONÍVEL', kind: 'unavailable', bold: true, align: 'center' }
    case 'outra_loja':
      return { text: 'EM OUTRA LOJA', sub: e.note, kind: 'away', bold: true, align: 'center' }
  }
}

function dayHeader(d: DateStr, holidays: Map<DateStr, string>, label: string): DocCell {
  const hol = holidays.has(d)
  return {
    text: label,
    sub: hol ? 'Feriado' : undefined,
    bold: true,
    align: 'center',
    emphasis: hol ? 'holiday' : weekdayMon0(d) === 6 ? 'sunday' : undefined,
  }
}

const group = (text: string, span: number, sub?: string): DocCell[] => [{ text, sub, kind: 'group', bold: true, colSpan: span, align: 'left' }]

function groupedRows<T extends { department: string }>(
  rows: T[],
  byDept: boolean,
  span: number,
  render: (r: T) => DocCell[][],
): DocCell[][] {
  const out: DocCell[][] = []
  let last = ''
  for (const r of rows) {
    if (byDept && r.department !== last) {
      out.push(group(r.department, span))
      last = r.department
    }
    out.push(...render(r))
  }
  return out
}

const minutesOf = (idx: ReturnType<typeof entryIndex>, id: string, days: DateStr[]) =>
  days.reduce((s, d) => s + netMinutes(idx(id, d) ?? ({ kind: 'folga' } as Entry)), 0)

const count = (idx: ReturnType<typeof entryIndex>, id: string, days: DateStr[], kind: Entry['kind']) =>
  days.filter((d) => idx(id, d)?.kind === kind).length

const LEGEND: { label: string; kind: CellKind }[] = [
  { label: 'Trabalho', kind: 'work' },
  { label: 'Folga', kind: 'off' },
  { label: 'Férias', kind: 'vacation' },
  { label: 'Afastamento', kind: 'leave' },
  { label: 'Indisponível', kind: 'unavailable' },
]

/* ---------- modelo 1: semanal ---------- */
function weekly(ds: ExportDataset, o: ExportOptions, f: Filtered): DocSection[] {
  const idx = entryIndex(f.entries)
  const holidays = new Map(ds.holidays.map((h) => [h.date, h.name]))
  const weeks = new Map<DateStr, DateStr[]>()
  for (const d of f.days) {
    const ws = startOfWeek(d)
    weeks.set(ws, [...(weeks.get(ws) ?? []), d])
  }
  const sections: DocSection[] = []
  for (const [, wdays] of weeks) {
    const head: DocCell[] = [
      { text: 'Funcionário', bold: true, align: 'left' },
      ...wdays.map((d) => dayHeader(d, holidays, `${WEEKDAY_SHORT[weekdayMon0(d)]?.toUpperCase()} ${d.slice(8, 10)}`)),
    ]
    if (o.showTotals) head.push({ text: 'Horas', bold: true, align: 'center' })
    const span = head.length
    const body = groupedRows(f.employees, o.groupByDept, span, (emp) => {
      const row: DocCell[] = [{ text: emp.name, sub: emp.role, align: 'left' }, ...wdays.map((d) => dayCell(idx(emp.id, d), o, ds.names.role))]
      if (o.showTotals) row.push({ text: formatDuration(minutesOf(idx, emp.id, wdays)), kind: 'total', align: 'center', bold: true })
      return [row]
    })
    const first = wdays[0] as DateStr
    const last = wdays[wdays.length - 1] as DateStr
    sections.push({
      heading: weeks.size > 1 || first !== o.from || last !== o.to ? `Semana de ${dm(first)} a ${dm(last)}` : undefined,
      tables: [{ head: [head], body, weights: [2.6, ...wdays.map(() => 1.5), ...(o.showTotals ? [0.9] : [])], fixedCols: 1 }],
    })
  }
  return sections
}

/* ---------- modelo 2: mensal ---------- */
const DAY_MIN_MM = 5.6
const FIXED_MM = 64 // funcionário (38) + função (26)
const TOTALS_MM = 10

function monthly(ds: ExportDataset, o: ExportOptions, f: Filtered): DocSection[] {
  const idx = entryIndex(f.entries)
  const holidays = new Map(ds.holidays.map((h) => [h.date, h.name]))
  const paper = PAPER_MM[o.paper]
  const width = (o.orientation === 'landscape' ? paper.h : paper.w) - 2 * MARGIN_MM
  const totalsCols = 2 + (o.showTotals ? 1 : 0)
  const fit = Math.min(o.maxDayColumns ?? Infinity, Math.floor((width - FIXED_MM - TOTALS_MM * totalsCols) / DAY_MIN_MM))
  let chunk = f.days.length
  if (fit < f.days.length) {
    // divide em blocos de tamanho parecido (ex.: 31 dias -> 11/11/9), nunca um bloco de poucos dias
    const blocks = Math.ceil(f.days.length / Math.max(7, fit))
    chunk = Math.ceil(f.days.length / blocks)
  }

  const chunks: DateStr[][] = []
  for (let i = 0; i < f.days.length; i += chunk) chunks.push(f.days.slice(i, i + chunk))

  const tables: DocTable[] = chunks.map((cd, ci) => {
    const lastChunk = ci === chunks.length - 1
    const head1: DocCell[] = [
      { text: 'Funcionário', bold: true, align: 'left' },
      { text: 'Função', bold: true, align: 'left' },
      ...cd.map((d) => ({ ...dayHeader(d, holidays, String(Number(d.slice(8, 10)))), sub: undefined })),
    ]
    const head2: DocCell[] = [
      { text: '', align: 'left' },
      { text: '', align: 'left' },
      ...cd.map((d) => ({ ...dayHeader(d, holidays, (WEEKDAY_SHORT[weekdayMon0(d)] as string).slice(0, 1).toUpperCase()), sub: undefined })),
    ]
    if (lastChunk) {
      head1.push({ text: 'Dias', bold: true, align: 'center' }, { text: 'Folgas', bold: true, align: 'center' })
      head2.push({ text: '', align: 'center' }, { text: '', align: 'center' })
      if (o.showTotals) {
        head1.push({ text: 'Horas', bold: true, align: 'center' })
        head2.push({ text: '', align: 'center' })
      }
    }
    const span = head1.length
    const body = groupedRows(f.employees, o.groupByDept, span, (emp) => {
      const row: DocCell[] = [
        { text: emp.name, align: 'left' },
        { text: emp.role, align: 'left' },
        ...cd.map((d): DocCell => {
          const e = idx(emp.id, d)
          if (!e) return { text: '', kind: 'empty', align: 'center' }
          if (e.kind === 'trabalho') return { text: e.start !== undefined ? String(Math.floor(e.start / 60)).padStart(2, '0') : 'T', kind: 'work', align: 'center' }
          if (e.kind === 'folga') return { text: 'F', kind: 'off', bold: true, align: 'center' }
          if (e.kind === 'ferias') return { text: 'Fé', kind: 'vacation', bold: true, align: 'center' }
          if (e.kind === 'afastamento') return { text: 'Af', kind: 'leave', bold: true, align: 'center' }
          return { text: 'In', kind: 'unavailable', bold: true, align: 'center' }
        }),
      ]
      if (lastChunk) {
        row.push(
          { text: String(count(idx, emp.id, f.days, 'trabalho')), kind: 'total', bold: true, align: 'center' },
          { text: String(count(idx, emp.id, f.days, 'folga')), kind: 'total', bold: true, align: 'center' },
        )
        if (o.showTotals) row.push({ text: formatDuration(minutesOf(idx, emp.id, f.days)), kind: 'total', bold: true, align: 'center' })
      }
      return [row]
    })
    return {
      title: chunks.length > 1 ? `Dias ${dm(cd[0] as DateStr)} a ${dm(cd[cd.length - 1] as DateStr)}` : undefined,
      head: [head1, head2],
      body,
      weights: [FIXED_MM * 0.6, FIXED_MM * 0.4, ...cd.map(() => DAY_MIN_MM), ...(lastChunk ? Array(totalsCols).fill(TOTALS_MM) : [])],
      fixedCols: 2,
    }
  })
  return [{ tables }]
}

/* ---------- modelo 3: detalhado ---------- */
function detailed(_ds: ExportDataset, o: ExportOptions, f: Filtered): DocSection[] {
  const idx = entryIndex(f.entries)
  const multiWeek = f.days.length > 7
  const head: DocCell[] = ['Data', 'Dia', 'Entrada', 'Saída', 'Intervalo', 'Jornada', 'Observações'].map((t, i) => ({ text: t, bold: true, align: i >= 2 && i <= 5 ? 'center' : 'left' }))
  const body: DocCell[][] = []
  let lastDept = ''
  for (const emp of f.employees) {
    if (o.groupByDept && emp.department !== lastDept) {
      body.push(group(emp.department, 7))
      lastDept = emp.department
    }
    body.push([{ text: `${emp.name} — ${emp.role}`, sub: `${emp.department} · jornada contratual ${formatDuration(emp.weeklyMinutes)} por semana`, kind: 'group', bold: true, colSpan: 7, align: 'left' }])
    const byWeek = new Map<DateStr, DateStr[]>()
    for (const d of f.days) byWeek.set(startOfWeek(d), [...(byWeek.get(startOfWeek(d)) ?? []), d])
    for (const [, wd] of byWeek) {
      for (const d of wd) {
        const e = idx(emp.id, d)
        const base = { align: 'center' as const }
        let row: DocCell[]
        if (e?.kind === 'trabalho') {
          row = [
            { text: dm(d) }, { text: WEEKDAY_SHORT[weekdayMon0(d)] as string },
            { text: e.start !== undefined ? formatHHMM(e.start) : '', kind: 'work', ...base },
            { text: e.end !== undefined ? formatHHMM(e.end) : '', ...base },
            { text: formatDuration(e.breakMinutes ?? 0), ...base },
            { text: formatDuration(netMinutes(e)), ...base, bold: true },
            { text: e.note ?? '' },
          ]
        } else {
          const c = dayCell(e, o)
          row = [{ text: dm(d) }, { text: WEEKDAY_SHORT[weekdayMon0(d)] as string }, { text: c.text, kind: c.kind, bold: true, ...base }, { text: '' }, { text: '' }, { text: '' }, { text: e?.note ?? '' }]
        }
        body.push(row)
      }
      if (multiWeek) {
        const m = minutesOf(idx, emp.id, wd)
        body.push([{ text: `Semana de ${dm(wd[0] as DateStr)} a ${dm(wd[wd.length - 1] as DateStr)}: ${count(idx, emp.id, wd, 'trabalho')} dias · ${formatDuration(m)}`, kind: 'total', colSpan: 7, align: 'right', bold: true }])
      }
    }
    const total = minutesOf(idx, emp.id, f.days)
    body.push([{ text: `Total do período: ${count(idx, emp.id, f.days, 'trabalho')} dias trabalhados · ${count(idx, emp.id, f.days, 'folga')} folgas · ${formatDuration(total)}`, kind: 'total', colSpan: 7, align: 'right', bold: true }])
  }
  return [{ tables: [{ head: [head], body, weights: [1, 0.8, 1.2, 1.2, 1.2, 1.2, 4], fixedCols: 2 }] }]
}

/* ---------- modelo 4: individual ---------- */
function individual(ds: ExportDataset, o: ExportOptions, f: Filtered): DocSection[] {
  const idx = entryIndex(f.entries)
  const weeks = new Map<DateStr, DateStr[]>()
  for (const d of f.days) weeks.set(startOfWeek(d), [...(weeks.get(startOfWeek(d)) ?? []), d])
  return f.employees.map((emp, i): DocSection => {
    const head: DocCell[] = WEEKDAY_SHORT.map((w) => ({ text: w.toUpperCase(), bold: true, align: 'center' as const }))
    const body: DocCell[][] = [...weeks.keys()].map((ws) =>
      Array.from({ length: 7 }, (_, k): DocCell => {
        const d = addDays(ws, k)
        if (d < o.from || d > o.to) return { text: '', kind: 'empty', align: 'center' }
        const c = dayCell(idx(emp.id, d), o, ds.names.role)
        return { ...c, sub: [dm(d), c.sub].filter(Boolean).join(' · ') }
      }),
    )
    return {
      heading: emp.name,
      pageBreakBefore: i > 0,
      paragraphs: [
        `${ds.storeName} · ${emp.role} · ${emp.department}`,
        `Período: ${dmy(o.from)} a ${dmy(o.to)}`,
        `Dias trabalhados: ${count(idx, emp.id, f.days, 'trabalho')} · Folgas: ${count(idx, emp.id, f.days, 'folga')} · Horas no período: ${formatDuration(minutesOf(idx, emp.id, f.days))}`,
      ],
      tables: [{ head: [head], body, weights: Array(7).fill(1), fixedCols: 0 }],
    }
  })
}

/* ---------- modelo 5: relatório gerencial ---------- */
export function missingSentence(missing: number, shift: string, dept: string, date: DateStr): string {
  const verb = missing === 1 ? `Falta ${missing} funcionário` : `Faltam ${missing} funcionários`
  return `${verb} no turno ${shift} do setor ${dept} em ${dm(date)} (${WD_LONG[weekdayMon0(date)]}).`
}

function managerial(ds: ExportDataset, o: ExportOptions, f: Filtered): DocSection[] {
  const kv = (rows: [string, string][]): DocTable => ({
    head: [[{ text: 'Indicador', bold: true, align: 'left' }, { text: 'Valor', bold: true, align: 'right' }]],
    body: rows.map(([k, v]) => [{ text: k, align: 'left' as const }, { text: v, align: 'right' as const, bold: true }]),
    weights: [3, 1.2],
    fixedCols: 1,
  })
  const deptName = (id: string) => ds.names.department[id] ?? id
  const shiftName = (id: string) => ds.names.shift[id] ?? id
  const inRange = <T extends { date: DateStr }>(x: T) => x.date >= o.from && x.date <= o.to
  const deptOk = (id: string) => o.department === 'all' || deptName(id) === o.department
  const cov = ds.coverage.filter(inRange).filter((c) => deptOk(c.departmentId))
  const defs = ds.deficits.filter(inRange).filter((d) => deptOk(d.departmentId))
  const peaks = (ds.peaks ?? []).filter(inRange).filter((p) => deptOk(p.departmentId))
  const work = f.entries.filter((e) => e.kind === 'trabalho')
  const totalMin = work.reduce((s, e) => s + netMinutes(e), 0)
  const missingTotal = defs.reduce((s, d) => s + d.missing, 0)
  const deficitDays = new Set(defs.map((d) => d.date)).size

  const depts = [...new Set(f.employees.map((e) => e.department))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const byDeptRows: DocCell[][] = depts.map((d) => {
    const ids = new Set(f.employees.filter((e) => e.department === d).map((e) => e.id))
    const min = work.filter((e) => ids.has(e.employeeId)).reduce((s, e) => s + netMinutes(e), 0)
    return [
      { text: d, align: 'left' },
      { text: String(ids.size), align: 'center' },
      { text: formatDuration(min), align: 'center' },
      { text: formatDuration(ids.size ? Math.round(min / ids.size) : 0), align: 'center' },
    ]
  })

  const dayRows: DocCell[][] = f.days.map((d) => {
    const c = cov.filter((x) => x.date === d)
    const required = c.reduce((s, x) => s + x.required, 0)
    const assigned = c.reduce((s, x) => s + x.assigned, 0)
    const working = work.filter((e) => e.date === d).length
    const missing = Math.max(0, required - assigned)
    return [
      { text: dm(d), align: 'left' },
      { text: WEEKDAY_SHORT[weekdayMon0(d)] as string, align: 'left' },
      { text: String(required), align: 'center' },
      { text: String(assigned), align: 'center' },
      { text: String(missing), align: 'center', bold: missing > 0, kind: missing > 0 ? 'unavailable' : undefined },
      { text: String(Math.max(0, working - assigned)), align: 'center' },
    ]
  })

  const alerts: string[] = [
    ...(ds.conflicts.length ? [`${ds.conflicts.length} violação(ões) de regra obrigatória na escala.`] : []),
    ...ds.warnings.map((w) => w.message),
  ]
  const hdr = (labels: string[], leftCols = 1): DocCell[][] => [labels.map((t, i) => ({ text: t, bold: true, align: i < leftCols ? ('left' as const) : ('center' as const) }))]

  return [
    {
      heading: 'Resumo',
      tables: [
        kv([
          ['Funcionários escalados', String(f.employees.length)],
          ['Horas escaladas', formatDuration(totalMin)],
          ['Dias de folga concedidos', String(f.entries.filter((e) => e.kind === 'folga').length)],
          ['Dias com déficit de cobertura', String(deficitDays)],
          ['Postos sem cobertura', String(missingTotal)],
          ['Violações obrigatórias', String(ds.conflicts.length)],
        ]),
      ],
    },
    { heading: 'Equipes por setor', tables: [{ head: hdr(['Setor', 'Funcionários', 'Horas escaladas', 'Média por pessoa']), body: byDeptRows, weights: [2.5, 1, 1.2, 1.2], fixedCols: 1 }] },
    { heading: 'Cobertura por dia', tables: [{ head: hdr(['Data', 'Dia', 'Necessários', 'Escalados', 'Déficit', 'Excedente'], 2), body: dayRows, weights: [1, 1, 1.2, 1.2, 1.2, 1.2], fixedCols: 2 }] },
    {
      heading: 'Déficits operacionais',
      paragraphs: defs.length
        ? defs.map((d) => missingSentence(d.missing, shiftName(d.shiftId), deptName(d.departmentId), d.date))
        : ['Nenhum déficit de cobertura no período.'],
      tables: [],
    },
    ...(peaks.length
      ? [{
          heading: 'Horários de pico',
          paragraphs: peaks.map((p) => {
            const missing = Math.max(0, p.required - p.assigned)
            return `${dm(p.date)} (${WD_LONG[weekdayMon0(p.date)]}), ${formatHHMM(p.start)}–${formatHHMM(p.end)}, setor ${deptName(p.departmentId)}: ${p.assigned} de ${p.required} pessoas.${missing ? ` Faltam ${missing}.` : ''}`
          }),
          tables: [],
        }]
      : []),
    { heading: 'Alertas', paragraphs: alerts.length ? alerts : ['Nenhum alerta.'], tables: [] },
  ]
}

/* ---------- montagem ---------- */
const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function buildDocument(ds: ExportDataset, o: ExportOptions): ExportDocument {
  const f = filterDataset(ds, o)
  const builders = { semanal: weekly, mensal: monthly, detalhado: detailed, individual, gerencial: managerial }
  const sections = builders[o.model](ds, o, f)
  const approved = ds.status === 'aprovada'
  const legend = o.model === 'mensal' ? LEGEND.map((l) => (l.kind === 'work' ? { ...l, label: 'Trabalho (hora de entrada)' } : l)) : LEGEND
  return {
    model: o.model,
    title: o.model === 'gerencial' ? 'RELATÓRIO GERENCIAL DE ESCALA' : 'ESCALA DE TRABALHO',
    company: ds.company,
    storeName: ds.storeName,
    info: [
      { label: 'Unidade', value: ds.storeName },
      { label: 'Período', value: `${dmy(o.from)} a ${dmy(o.to)}` },
      { label: 'Setor', value: o.department === 'all' ? 'Todos' : o.department },
      { label: 'Regime', value: '5x2' },
    ],
    sections,
    legend: o.model === 'gerencial' ? [] : f.entries.some((e) => e.kind === 'outra_loja') ? [...legend, { label: 'Em outra loja', kind: 'away' as const }] : legend,
    statusLabel: statusUpper(ds.status),
    isApproved: approved,
    versionLabel: `Versão ${ds.version}`,
    issuedLabel: dmy(ds.issuedAt),
    approvedByLabel: approved && ds.approvedBy ? `Aprovada por ${ds.approvedBy}` : null,
    showLogo: o.showLogo,
    fileBase: `escala-${slug(ds.storeName)}-${o.model}-${o.from}_${o.to}`,
    paper: o.paper,
    orientation: o.orientation,
  }
}
