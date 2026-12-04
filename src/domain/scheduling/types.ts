import type { DateStr } from '../calculations/dates'

/** Perfil de regras trabalhistas (parâmetros configuráveis, com vigência). Durações em minutos. */
export interface WorkRule {
  id: string
  name: string
  weeklyMaxMinutes: number
  dailyMaxMinutes: number
  workDays: number
  maxConsecutiveDays: number
  minBreakMinutes: number
  minRestBetweenShiftsMinutes: number
  /** Em qualquer janela de N domingos consecutivos, ao menos 1 deve ser folga. */
  sundayOffEveryWeeks: number
  requireConsecutiveDaysOff: boolean
  validFrom: DateStr
  validTo: DateStr | null
  /** Padrão de perfil: aplicado a quem não tem regra própria. */
  isDefault: boolean
  rhValidated: boolean
  legalReference?: string
}

export interface Shift {
  id: string
  name: string
  /** Minutos desde 00:00. */
  start: number
  end: number
  breakMinutes: number
  netMinutes: number
}

export interface Employee {
  id: string
  name: string
  departmentId: string
  jobRoleId: string
  /** Jornada semanal contratual em minutos. */
  weeklyMinutes: number
  /** 0=segunda … 6=domingo. */
  fixedDaysOff: number[]
  preferredDaysOff: number[]
  /** Vazio = qualquer turno da loja. */
  allowedShiftIds: string[]
  defaultShiftId: string | null
  ruleId: string | null
  active: boolean
  /** Folguista: como ele entra na escala DESTA loja. Ausente = funcionário comum. */
  floater?: FloaterPlan
  /** Pares setor + função além do cadastro (ex.: Açougue/Balconista). O do cadastro vale sempre. */
  roles?: Post[]
}

/** Posto: setor + função ocupados num dia. */
export interface Post {
  departmentId: string
  jobRoleId: string
}

/** Plano do folguista para a loja que está sendo gerada (0=segunda … 6=domingo). */
export interface FloaterPlan {
  /** 'origem': loja do cadastro; 'coberta': loja em que ele cobre folgas. */
  here: 'origem' | 'coberta'
  /** Dias fixos nesta loja: sempre escalados (salvo regra, que vira aviso). */
  fixedHere: number[]
  /** Dias fixos em outra loja: indisponíveis aqui. */
  fixedElsewhere: number[]
  /** Só na origem: semanas (segunda) em que todas as lojas cobertas já têm escala; nelas a origem completa a jornada. */
  completeWeeks: DateStr[]
  /** Só na origem: lojas cobertas ainda sem escala, por semana (para o aviso). */
  pendingStores?: Record<DateStr, string[]>
}

/** 'outra_loja': dia em que o folguista está em outra loja (vem do cadastro, não da gaveta). */
export type AbsenceKind = 'ferias' | 'afastamento' | 'indisponivel' | 'outra_loja'

export interface Absence {
  employeeId: string
  kind: AbsenceKind
  startDate: DateStr
  endDate: DateStr
  /** ex.: nome da loja em que a pessoa está */
  note?: string
}

export interface Coverage {
  weekday: number
  departmentId: string
  jobRoleId: string | null
  shiftId: string
  minCount: number
}

/** Funcionamento da loja num dia da semana. `close` em minutos desde 00:00. */
export interface StoreHour {
  weekday: number
  isOpen: boolean
  close: number | null
}

/** Horário de pico: mínimo de pessoas do setor de turno durante a janela inteira. Recorrente (weekday) OU de uma data. */
export interface Peak {
  departmentId: string
  weekday: number | null
  date: DateStr | null
  start: number
  end: number
  minCount: number
}

/** Atendimento de um pico em uma data. */
export interface PeakCell {
  date: DateStr
  departmentId: string
  start: number
  end: number
  required: number
  assigned: number
}

export type EntryKind = 'trabalho' | 'folga' | 'ferias' | 'afastamento' | 'indisponivel' | 'outra_loja'

export interface Entry {
  employeeId: string
  date: DateStr
  kind: EntryKind
  shiftId?: string | null
  /** Horários efetivos (permitem edição manual). Minutos desde 00:00. */
  start?: number
  end?: number
  breakMinutes?: number
  note?: string
  /** Posto do dia, só quando diferente do cadastro (folguista com funções extras). */
  departmentId?: string
  jobRoleId?: string
}

export type ViolationCode =
  | 'DUPLICADO'
  | 'INATIVO'
  | 'AUSENCIA'
  | 'FOLGA_FIXA'
  | 'TURNO_NAO_PERMITIDO'
  | 'TURNO_INEXISTENTE'
  | 'HORAS_DIA'
  | 'INTERVALO'
  | 'DIAS_SEMANA'
  | 'HORAS_SEMANA'
  | 'DESCANSO'
  | 'CONSECUTIVOS'
  | 'DOMINGO'
  | 'FOLGAS_NAO_CONSECUTIVAS'
  | 'SEM_REGRA'
  | 'FUNCAO_NAO_HABILITADA'

export interface Violation {
  code: ViolationCode
  employeeId?: string
  date?: DateStr
  message: string
}

export interface Deficit {
  date: DateStr
  departmentId: string
  jobRoleId: string | null
  shiftId: string
  required: number
  assigned: number
  missing: number
}

export interface Warning {
  code: string
  message: string
  employeeId?: string
  date?: DateStr
}

export interface ScheduleContext {
  employees: Employee[]
  shifts: Shift[]
  rules: WorkRule[]
  absences: Absence[]
  coverages: Coverage[]
  /** Horário da loja; ausente = não verificado. */
  storeHours?: StoreHour[]
  /** Dias e horários de pico; ausente = nenhum. */
  peaks?: Peak[]
  /** Trabalho já lançado em OUTRAS lojas (folguista), só leitura: conta na semana, no descanso e nos dias seguidos. */
  external?: Entry[]
  /** Entradas anteriores ao período (histórico aprovado), usadas só como contexto. */
  history: Entry[]
}

export type GenerationStatus =
  | 'viavel'
  | 'deficit_operacional'
  | 'inviavel_comprovado'
  | 'nao_encontrada_no_limite'
  | 'config_invalida'
  /** montada à mão, sem o gerador */
  | 'manual'

export interface GenerationInput extends ScheduleContext {
  periodStart: DateStr
  periodEnd: DateStr
  /** Limite de reotimizações da busca local. */
  maxIterations?: number
}

export interface GenerationResult {
  status: GenerationStatus
  /** Intervalo efetivamente gerado (semanas completas). */
  rangeStart: DateStr
  rangeEnd: DateStr
  entries: Entry[]
  conflicts: Violation[]
  deficits: Deficit[]
  /** Atendimento dos horários de pico (required x assigned). */
  peaks: PeakCell[]
  warnings: Warning[]
  /** Mensagens de diagnóstico em português. */
  diagnostics: string[]
  iterations: number
  hoursByEmployee: Record<string, number>
}
