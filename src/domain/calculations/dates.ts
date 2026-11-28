/** Datas de calendário como string YYYY-MM-DD (sem fuso). Dia da semana: 0=segunda … 6=domingo. */

export type DateStr = string

const DAY_MS = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')

function toUTC(d: DateStr): number {
  const [y, m, day] = d.split('-').map(Number)
  if (!y || !m || !day) throw new Error(`Data inválida: "${d}". Use AAAA-MM-DD.`)
  return Date.UTC(y, m - 1, day)
}

function fromUTC(ms: number): DateStr {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

// Memoização: funções puras chamadas milhares de vezes pelo motor sobre poucas datas distintas.
const addCache = new Map<string, DateStr>()
const wdCache = new Map<DateStr, number>()
const CACHE_LIMIT = 50_000

export function addDays(d: DateStr, n: number): DateStr {
  const k = d + '|' + n
  let r = addCache.get(k)
  if (r === undefined) {
    r = fromUTC(toUTC(d) + n * DAY_MS)
    if (addCache.size > CACHE_LIMIT) addCache.clear()
    addCache.set(k, r)
  }
  return r
}

export function weekdayMon0(d: DateStr): number {
  let r = wdCache.get(d)
  if (r === undefined) {
    r = (new Date(toUTC(d)).getUTCDay() + 6) % 7
    if (wdCache.size > CACHE_LIMIT) wdCache.clear()
    wdCache.set(d, r)
  }
  return r
}

export const isSunday = (d: DateStr) => weekdayMon0(d) === 6

export function startOfWeek(d: DateStr): DateStr {
  return addDays(d, -weekdayMon0(d))
}

export function endOfWeek(d: DateStr): DateStr {
  return addDays(startOfWeek(d), 6)
}

export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY_MS)
}

export function eachDay(start: DateStr, end: DateStr): DateStr[] {
  const out: DateStr[] = []
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d)
  return out
}

/** Expande o período para semanas completas (segunda a domingo). */
export function expandToFullWeeks(start: DateStr, end: DateStr): { start: DateStr; end: DateStr } {
  return { start: startOfWeek(start), end: endOfWeek(end) }
}

/** "2026-03-02" -> "02/03". */
export const dm = (d: DateStr) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
/** "2026-03-02" -> "02/03/2026". */
export const dmy = (d: DateStr) => `${dm(d)}/${d.slice(0, 4)}`

export const WEEKDAY_LABELS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
export const WEEKDAY_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
