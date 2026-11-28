import { eachDay, weekdayMon0 } from '../calculations/dates'
import type { Entry } from '../scheduling/types'
import type { ExportDataset, ExportOptions } from './types'

const OPEN = { id: 'abertura', name: 'Abertura', start: 420, end: 984, brk: 60 } // 07:00–16:24
const CLOSE = { id: 'fechamento', name: 'Fechamento', start: 576, end: 1140, brk: 60 } // 09:36–19:00

const LONG_NAMES = [
  'Maria Aparecida dos Santos Albuquerque Figueiredo',
  'João Pedro de Oliveira Nascimento Junior',
  'Ana Clara Rodrigues Monteiro de Carvalho',
]

/**
 * Dataset sintético para testes de exportação: `n` funcionários em 2 setores, 5x2 rotativo
 * (folgas deslocadas por funcionário), alguns com férias/afastamento e nomes longos.
 */
export function makeDataset(n: number, start: string, end: string, over: Partial<ExportDataset> = {}): ExportDataset {
  const days = eachDay(start, end)
  const employees = Array.from({ length: n }, (_, i) => ({
    id: `e${String(i).padStart(2, '0')}`,
    name: i % 7 === 3 ? (LONG_NAMES[i % LONG_NAMES.length] as string) : `Funcionário ${String(i + 1).padStart(2, '0')}`,
    role: i % 2 ? 'Operador de caixa' : 'Peixeiro',
    department: i % 2 ? 'Caixa' : 'Peixaria',
    weeklyMinutes: 2640,
  }))
  const entries: Entry[] = []
  employees.forEach((e, i) => {
    days.forEach((d, di) => {
      const wd = weekdayMon0(d)
      const offA = (i + Math.floor(di / 7)) % 7
      const offB = (offA + 1) % 7
      if (i % 11 === 4 && di >= 3 && di <= 9) {
        entries.push({ employeeId: e.id, date: d, kind: 'ferias' })
      } else if (i % 13 === 6 && di >= 10 && di <= 12) {
        entries.push({ employeeId: e.id, date: d, kind: 'afastamento' })
      } else if (wd === offA || wd === offB) {
        entries.push({ employeeId: e.id, date: d, kind: 'folga' })
      } else {
        const s = i % 3 === 0 ? CLOSE : OPEN
        entries.push({ employeeId: e.id, date: d, kind: 'trabalho', shiftId: s.id, start: s.start, end: s.end, breakMinutes: s.brk })
      }
    })
  })
  return {
    company: 'Grupo JB Pescados',
    storeName: 'Peixaria JB de Bangu',
    scheduleStart: start,
    scheduleEnd: end,
    version: 1,
    status: 'rascunho',
    approvedBy: null,
    issuedAt: '2026-12-01',
    employees,
    entries,
    coverage: days.map((d) => ({ date: d, departmentId: 'd-peix', jobRoleId: null, shiftId: 'abertura', required: 3, assigned: 2 })),
    deficits: [{ date: days[0] as string, departmentId: 'd-peix', jobRoleId: null, shiftId: 'abertura', required: 3, assigned: 2, missing: 1 }],
    conflicts: [],
    warnings: [],
    holidays: [],
    names: { department: { 'd-peix': 'Peixaria' }, shift: { abertura: 'Abertura', fechamento: 'Fechamento' } },
    ...over,
  }
}

export function baseOptions(from: string, to: string, over: Partial<ExportOptions> = {}): ExportOptions {
  return {
    model: 'semanal',
    format: 'pdf',
    paper: 'a4',
    orientation: 'landscape',
    department: 'all',
    employeeIds: [],
    showBreaks: false,
    showTotals: true,
    groupByDept: true,
    showLogo: true,
    from,
    to,
    ...over,
  }
}
