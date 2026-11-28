/** Utilitários de horário. Tudo em minutos inteiros desde 00:00. */

export function parseHHMM(value: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value)
  if (!m) throw new Error(`Horário inválido: "${value}". Use HH:MM.`)
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) throw new Error(`Horário inválido: "${value}".`)
  return h * 60 + min
}

export function formatHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Ex.: 504 -> "8h24". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${h}h${String(m).padStart(2, '0')}`
}

/** Jornada líquida = saída − entrada − intervalo. Somente turnos no mesmo dia. */
export function netShiftMinutes(start: string, end: string, breakMinutes: number): number {
  const s = parseHHMM(start)
  const e = parseHHMM(end)
  if (e <= s) {
    throw new Error('A saída deve ser depois da entrada: o MVP aceita somente turnos no mesmo dia.')
  }
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0) {
    throw new Error('O intervalo deve ser um número inteiro de minutos.')
  }
  const net = e - s - breakMinutes
  if (net <= 0) throw new Error('O intervalo não pode ser maior ou igual à jornada.')
  return net
}
