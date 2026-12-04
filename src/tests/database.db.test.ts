import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
import { makeRule } from '@/domain/scheduling/fixtures'
import { generateSchedule } from '@/domain/scheduling/engine'
import { applyFloaters } from '@/services/floaters'
import type { FloaterContext } from '@/services/floaters'
import { toShift } from '@/services/mappers'
import { anonClient, dbReachable, loginAs, must } from './dbHelpers'

const reachable = await dbReachable()

interface World {
  admin: SupabaseClient
  manager: SupabaseClient
  storeId: string
  shiftId: string
  deptId: string
  roleId: string
  empIds: string[]
}

let versionSeq = 0
const rand = () => Math.random().toString(36).slice(2, 8).toUpperCase()
const PERIOD = { period_start: '2026-01-05', period_end: '2026-01-11' }
let RULES_OK: unknown
let FORGED_RULES: unknown
const snap = (id: string, validated: boolean) => ({
  rules: [{ id, isDefault: true, rhValidated: validated, weeklyMaxMinutes: 2640, dailyMaxMinutes: 600, workDays: 5, maxConsecutiveDays: 6, minBreakMinutes: 60, minRestBetweenShiftsMinutes: 660, sundayOffEveryWeeks: 3 }],
})
const RULES_PENDING = { rules: [{ id: 'r', rhValidated: false }] }

describe.skipIf(!reachable)('banco: RLS, aprovação e histórico (Supabase local)', () => {
  let w: World

  /** Cria loja própria do teste, com turno e 2 funcionários, para isolar execuções. */
  async function newStore(admin: SupabaseClient) {
    const store = must(
      await admin.from('stores').insert({ name: `Loja Teste ${rand()}`, code: `T${rand()}${rand()}` }).select().single(),
      'criar loja',
    ) as { id: string }
    const shift = must(
      await admin
        .from('shifts')
        .insert({ store_id: store.id, name: 'Abertura', start_time: '07:00', end_time: '16:24', break_minutes: 60 })
        .select()
        .single(),
      'criar turno',
    ) as { id: string; net_minutes: number }
    return { store, shift }
  }

  async function newEmployee(admin: SupabaseClient, storeId: string, shiftId: string, name: string) {
    const e = must(
      await admin
        .from('employees')
        .insert({
          store_id: storeId,
          full_name: name,
          department_id: w.deptId,
          job_role_id: w.roleId,
          weekly_minutes: 2640,
          default_shift_id: shiftId,
        })
        .select()
        .single(),
      'criar funcionário',
    ) as { id: string }
    return e.id
  }

  /** Rascunho com entradas de trabalho; validated_at é gravado por último (edições o invalidam). */
  async function draft(
    client: SupabaseClient,
    opts: { violations?: number; deficit?: number; rules?: unknown; validated?: boolean; parentId?: string; version?: number } = {},
  ) {
    const s = must(
      await client
        .from('schedules')
        .insert({
          store_id: w.storeId,
          ...PERIOD,
          version: opts.version ?? ++versionSeq,
          parent_id: opts.parentId ?? null,
          rules_snapshot: opts.rules ?? RULES_OK,
          hard_violation_count: opts.violations ?? 0,
          deficit_count: opts.deficit ?? 0,
        })
        .select()
        .single(),
      'criar rascunho',
    ) as { id: string }
    const entries = w.empIds.map((employee_id, i) => ({
      schedule_id: s.id,
      employee_id,
      employee_name: `Funcionário ${i}`,
      department_id: w.deptId,
      job_role_id: w.roleId,
      date: '2026-01-05',
      kind: 'trabalho',
      shift_id: w.shiftId,
      start_minutes: 420,
      end_minutes: 984,
      break_minutes: 60,
    }))
    must(await client.from('schedule_entries').insert(entries), 'inserir entradas')
    if (opts.validated !== false) {
      must(
        await client.from('schedules').update({ validated_at: new Date().toISOString() }).eq('id', s.id).select(),
        'validar',
      )
    }
    return s.id
  }

  beforeAll(async () => {
    const admin = await loginAs('admin@demo.local')
    const manager = await loginAs('gestor@demo.local')
    const { store, shift } = await newStore(admin)
    const dept = must(await admin.from('departments').select('id').eq('name', 'Peixaria').single(), 'setor') as { id: string }
    const role = must(await admin.from('job_roles').select('id').eq('name', 'Peixeiro').single(), 'função') as { id: string }
    w = { admin, manager, storeId: store.id, shiftId: shift.id, deptId: dept.id, roleId: role.id, empIds: [] }
    w.empIds.push(await newEmployee(admin, store.id, shift.id, 'Teste A'))
    w.empIds.push(await newEmployee(admin, store.id, shift.id, 'Teste B'))
    const mkRule = async (validated: boolean) =>
      (must(
        await admin
          .from('work_rules')
          .insert({ name: "Regra teste " + rand(), weekly_max_minutes: 2640, daily_max_minutes: 600, work_days: 5, max_consecutive_days: 6, min_break_minutes: 60, min_rest_minutes: 660, sunday_off_every_weeks: 3, valid_from: '2020-01-01', rh_validated: validated })
          .select('id')
          .single(),
        'criar regra',
      ) as { id: string }).id
    RULES_OK = snap(await mkRule(true), true)
    FORGED_RULES = snap(await mkRule(false), true) // snapshot diz "validada", o cadastro diz que não
  })

  it('TEST-001/002: loja e funcionário válidos; turno calcula jornada líquida (8h24 = 504)', async () => {
    const { data } = await w.admin.from('shifts').select('net_minutes').eq('id', w.shiftId).single()
    expect(data?.net_minutes).toBe(504)
    const { data: emps } = await w.admin.from('employees').select('store_id').in('id', w.empIds)
    expect(emps?.every((e) => e.store_id === w.storeId)).toBe(true)
  })

  it('rejeita loja sem nome e turno de outra loja no funcionário', async () => {
    const bad = await w.admin.from('stores').insert({ name: '  ', code: `X${rand()}` })
    expect(bad.error).not.toBeNull()
    const other = await newStore(w.admin)
    const mix = await w.admin.from('employees').insert({
      store_id: w.storeId, full_name: 'Misto', department_id: w.deptId, job_role_id: w.roleId,
      weekly_minutes: 2640, default_shift_id: other.shift.id,
    })
    expect(mix.error?.message).toMatch(/turno padrão/)
  })

  it('TEST-019/031: gestor só enxerga a própria loja, mesmo por consulta direta', async () => {
    const stores = must(await w.manager.from('stores').select('code'), 'lojas') as { code: string }[]
    expect(stores.map((s) => s.code)).toEqual(['BANGU'])
    const direct = await w.manager.from('stores').select('*').eq('id', w.storeId)
    expect(direct.data).toEqual([])
    const emps = await w.manager.from('employees').select('id').in('id', w.empIds)
    expect(emps.data).toEqual([])
    const insert = await w.manager.from('employees').insert({
      store_id: w.storeId, full_name: 'Invasor', department_id: w.deptId, job_role_id: w.roleId, weekly_minutes: 2640,
    })
    expect(insert.error).not.toBeNull()
  })

  it('TEST-020: gestor não altera regras, setores nem aprova; anônimo não vê nada', async () => {
    const rule = await w.manager.from('work_rules').update({ rh_validated: true }).neq('id', '00000000-0000-0000-0000-000000000000').select()
    expect(rule.data ?? []).toEqual([])
    const dep = await w.manager.from('departments').insert({ name: `Hack ${rand()}` })
    expect(dep.error).not.toBeNull()
    const approve = await w.manager.rpc('approve_schedule', { p_id: '00000000-0000-0000-0000-000000000000' })
    expect(approve.error?.message).toMatch(/administradores/)
    const anon = await anonClient().from('stores').select('id')
    expect(anon.data ?? []).toEqual([])
  })

  it('TEST-017: bloqueia aprovação com violação obrigatória', async () => {
    const id = await draft(w.admin, { violations: 2 })
    const r = await w.admin.rpc('approve_schedule', { p_id: id })
    expect(r.error?.message).toMatch(/violação/)
  })

  it('TEST-030: bloqueia aprovação com regra não validada pelo RH', async () => {
    const id = await draft(w.admin, { rules: RULES_PENDING })
    const r = await w.admin.rpc('approve_schedule', { p_id: id })
    expect(r.error?.message).toMatch(/não validadas pelo RH/)
  })

  it('bloqueia aprovação com validação pendente e depois de editar entradas', async () => {
    const id = await draft(w.admin, { validated: false })
    expect((await w.admin.rpc('approve_schedule', { p_id: id })).error?.message).toMatch(/validação pendente/)
    must(await w.admin.from('schedules').update({ validated_at: new Date().toISOString() }).eq('id', id).select(), 'validar')
    must(await w.admin.from('schedule_entries').update({ note: 'editado' }).eq('schedule_id', id).select(), 'editar')
    expect((await w.admin.rpc('approve_schedule', { p_id: id })).error?.message).toMatch(/validação pendente/)
  })

  it('déficit operacional exige justificativa', async () => {
    const id = await draft(w.admin, { deficit: 2 })
    expect((await w.admin.rpc('approve_schedule', { p_id: id })).error?.message).toMatch(/justificativa/)
  })

  it('ninguém consegue marcar "aprovada" por UPDATE direto', async () => {
    const id = await draft(w.admin)
    const r = await w.admin.from('schedules').update({ status: 'aprovada' }).eq('id', id).select()
    expect(r.error ?? (r.data?.length === 0 ? { message: 'rls' } : null)).not.toBeNull()
  })

  it('TEST-018/033: aprovada é imutável; nova versão preserva o histórico; aprovações simultâneas conflitantes', async () => {
    // loja isolada para não colidir com outras escalas aprovadas
    const { store, shift } = await newStore(w.admin)
    const prev = { ...w }
    w.storeId = store.id
    w.shiftId = shift.id
    w.empIds = [await newEmployee(w.admin, store.id, shift.id, 'Iso A'), await newEmployee(w.admin, store.id, shift.id, 'Iso B')]
    try {
      const a = await draft(w.admin)
      const b = await draft(w.admin) // mesmo período/funcionários, sem vínculo de versão
      const [r1, r2] = await Promise.all([
        w.admin.rpc('approve_schedule', { p_id: a }),
        (await loginAs('admin@demo.local')).rpc('approve_schedule', { p_id: b }),
      ])
      const ok = [r1, r2].filter((r) => !r.error)
      const fail = [r1, r2].filter((r) => r.error)
      expect(ok).toHaveLength(1)
      expect(fail).toHaveLength(1)
      expect(fail[0]?.error?.message).toMatch(/conflita/)

      const approvedId = r1.error ? b : a
      // imutabilidade
      const upd = await w.admin.from('schedules').update({ status: 'rascunho' }).eq('id', approvedId).select()
      expect(upd.error?.message ?? 'bloqueado').toBeTruthy()
      const entryUpd = await w.admin.from('schedule_entries').update({ note: 'x' }).eq('schedule_id', approvedId).select()
      expect(entryUpd.error?.message).toMatch(/rascunho/)
      const del = await w.admin.from('schedule_entries').delete().eq('schedule_id', approvedId).select()
      expect(del.error?.message).toMatch(/rascunho/)
      const delSch = await w.admin.from('schedules').delete().eq('id', approvedId).select()
      expect(delSch.error?.message ?? 'rls').toBeTruthy()
      const still = must(await w.admin.from('schedules').select('status').eq('id', approvedId).single(), 'ler') as { status: string }
      expect(still.status).toBe('aprovada')

      // nova versão: cópia em rascunho; aprovar substitui a anterior sem apagá-la
      const rev = must(await w.admin.rpc('create_revision', { p_id: approvedId }), 'revisão') as unknown as string
      const copied = must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', rev), 'copiadas') as unknown[]
      expect(copied).toHaveLength(2)
      expect((await w.admin.rpc('create_revision', { p_id: approvedId })).error?.message).toMatch(/Já existe/)
      must(await w.admin.from('schedules').update({ validated_at: new Date().toISOString() }).eq('id', rev).select(), 'validar rev')
      expect((await w.admin.rpc('approve_schedule', { p_id: rev })).error).toBeNull()
      const old = must(await w.admin.from('schedules').select('status').eq('id', approvedId).single(), 'ler anterior') as { status: string }
      expect(old.status).toBe('substituida')
      const oldEntries = must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', approvedId), 'entradas antigas') as unknown[]
      expect(oldEntries).toHaveLength(2)
    } finally {
      Object.assign(w, prev)
    }
  })

  it('TEST-032: transferência não altera escala aprovada (snapshot preservado)', async () => {
    const { store, shift } = await newStore(w.admin)
    const empId = await newEmployee(w.admin, store.id, shift.id, 'Transferível')
    const prev = { ...w }
    w.storeId = store.id
    w.shiftId = shift.id
    w.empIds = [empId]
    try {
      const sid = await draft(w.admin)
      expect((await w.admin.rpc('approve_schedule', { p_id: sid })).error).toBeNull()
      const target = await newStore(w.admin)
      const tr = await w.admin.rpc('transfer_employee', { p_employee: empId, p_to_store: target.store.id, p_on: '2026-02-01' })
      expect(tr.error).toBeNull()
      const emp = must(await w.admin.from('employees').select('store_id').eq('id', empId).single(), 'emp') as { store_id: string }
      expect(emp.store_id).toBe(target.store.id)
      const sch = must(await w.admin.from('schedules').select('store_id, status').eq('id', sid).single(), 'sch') as { store_id: string; status: string }
      expect(sch).toEqual({ store_id: store.id, status: 'aprovada' })
      const entries = must(await w.admin.from('schedule_entries').select('employee_name').eq('schedule_id', sid), 'ent') as { employee_name: string }[]
      expect(entries).toHaveLength(1)
    } finally {
      Object.assign(w, prev)
    }
  })

  describe('auditoria: o servidor não confia no cliente', () => {
    it('snapshot forjado (diz validada, cadastro diz que não) é recusado', async () => {
      const id = await draft(w.admin, { rules: FORGED_RULES })
      expect((await w.admin.rpc('approve_schedule', { p_id: id })).error?.message).toMatch(/não conferem/)
    })

    it('contagem de violações forjada: funcionário inativo é detectado pelo servidor', async () => {
      const { store, shift } = await newStore(w.admin)
      const prev = { ...w }
      w.storeId = store.id; w.shiftId = shift.id
      w.empIds = [await newEmployee(w.admin, store.id, shift.id, 'Inativo X')]
      try {
        const id = await draft(w.admin) // hard_violation_count = 0 gravado pelo cliente
        must(await w.admin.from('employees').update({ status: 'inativo' }).eq('id', w.empIds[0] as string).select('id'), 'inativar')
        expect((await w.admin.rpc('approve_schedule', { p_id: id })).error?.message).toMatch(/verificação do servidor/)
      } finally { Object.assign(w, prev) }
    })

    it('servidor detecta folga fixa, ausência e excesso de dias na semana', async () => {
      const { store, shift } = await newStore(w.admin)
      const prev = { ...w }
      w.storeId = store.id; w.shiftId = shift.id
      const fixedEmp = await newEmployee(w.admin, store.id, shift.id, 'Folga fixa')
      must(await w.admin.from('employees').update({ fixed_days_off: [0] }).eq('id', fixedEmp).select('id'), 'folga fixa')
      w.empIds = [fixedEmp] // entrada na segunda 2026-01-05 = folga fixa
      try {
        const a = await draft(w.admin)
        expect((await w.admin.rpc('approve_schedule', { p_id: a })).error?.message).toMatch(/verificação do servidor/)

        const absEmp = await newEmployee(w.admin, store.id, shift.id, 'Ausente')
        must(await w.admin.from('employee_unavailability').insert({ employee_id: absEmp, kind: 'ferias', start_date: '2026-01-04', end_date: '2026-01-06' }).select('id'), 'ausência')
        w.empIds = [absEmp]
        const b = await draft(w.admin)
        expect((await w.admin.rpc('approve_schedule', { p_id: b })).error?.message).toMatch(/verificação do servidor/)

        const heavy = await newEmployee(w.admin, store.id, shift.id, 'Sobrecarga')
        w.empIds = [heavy]
        const c = await draft(w.admin)
        const extra = ['2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10'].map((date) => ({
          schedule_id: c, employee_id: heavy, employee_name: 'Sobrecarga', department_id: w.deptId, job_role_id: w.roleId,
          date, kind: 'trabalho', shift_id: w.shiftId, start_minutes: 420, end_minutes: 984, break_minutes: 60,
        }))
        must(await w.admin.from('schedule_entries').insert(extra), 'mais dias')
        must(await w.admin.from('schedules').update({ validated_at: new Date().toISOString() }).eq('id', c).select('id'), 'validar')
        expect((await w.admin.rpc('approve_schedule', { p_id: c })).error?.message).toMatch(/verificação do servidor/)
      } finally { Object.assign(w, prev) }
    })

    it('gravação das entradas é atômica: payload inválido não apaga o que existia', async () => {
      const id = await draft(w.admin)
      const before = must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', id), 'antes') as unknown[]
      const bad = [
        { employee_id: w.empIds[0], employee_name: 'A', date: '2026-01-05', kind: 'folga' },
        { employee_id: w.empIds[1], employee_name: 'B', date: '2026-01-05', kind: 'tipo-invalido' },
      ]
      const r = await w.admin.rpc('replace_schedule_entries', { p_schedule: id, p_entries: bad })
      expect(r.error).not.toBeNull()
      const after = must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', id), 'depois') as unknown[]
      expect(after).toHaveLength(before.length)
      const ok = await w.admin.rpc('replace_schedule_entries', { p_schedule: id, p_entries: bad.slice(0, 1) })
      expect(ok.error).toBeNull()
      expect((must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', id), 'final') as unknown[])).toHaveLength(1)
    })

    it('incluir pessoa de outra loja na escala é recusado, e nada muda', async () => {
      const id = await draft(w.admin)
      const before = must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', id), 'antes') as unknown[]
      const other = await newStore(w.admin)
      const stranger = await newEmployee(w.admin, other.store.id, other.shift.id, 'De outra loja')
      const r = await w.admin.rpc('replace_schedule_entries', { p_schedule: id, p_entries: [{ employee_id: stranger, employee_name: 'X', date: PERIOD.period_start, kind: 'folga' }] })
      expect(r.error?.message).toMatch(/loja da escala/)
      expect(must(await w.admin.from('schedule_entries').select('id').eq('schedule_id', id), 'depois') as unknown[]).toHaveLength(before.length)
    })

    it('cobertura: substituição atômica e bloqueada para loja sem acesso', async () => {
      const bad = await w.admin.rpc('replace_coverage', { p_store: w.storeId, p_rows: [{ weekday: 0, department_id: w.deptId, job_role_id: null, shift_id: w.shiftId, min_count: 2 }, { weekday: 9, department_id: w.deptId, job_role_id: null, shift_id: w.shiftId, min_count: 1 }] })
      expect(bad.error).not.toBeNull() // weekday 9 viola o check; nada deve ter sido gravado
      expect((must(await w.admin.from('coverage_requirements').select('id').eq('store_id', w.storeId), 'cov') as unknown[])).toHaveLength(0)
      const denied = await w.manager.rpc('replace_coverage', { p_store: w.storeId, p_rows: [] })
      expect(denied.error?.message).toMatch(/permissão/)
    })

    it('gestor não promove a si mesmo, não troca a loja da escala e não chama funções internas', async () => {
      const me = { user: { id: (await w.manager.auth.getUser()).data.user?.id ?? '' } }
      const up = await w.manager.from('profiles').update({ role: 'admin' }).eq('id', me.user.id).select()
      expect(up.data ?? []).toEqual([])
      const prof = must(await w.admin.from('profiles').select('role').eq('id', me.user.id).single(), 'perfil') as { role: string }
      expect(prof.role).toBe('manager')
      const acc = await w.manager.rpc('set_user_store_access', { p_user: me.user.id, p_stores: [w.storeId] })
      expect(acc.error?.message).toMatch(/administradores/)
      expect((await w.manager.rpc('handle_new_user')).error).not.toBeNull()
      const id = await draft(w.admin)
      const other = await newStore(w.admin)
      const move = await w.admin.from('schedules').update({ store_id: other.store.id }).eq('id', id).select()
      expect(move.error?.message).toMatch(/não podem ser alterados/)
    })
  })

  describe('horários de pico', () => {
    const row = (over: Record<string, unknown> = {}) => ({ department_id: w.deptId, weekday: 5, peak_date: null, start_time: '10:00', end_time: '14:00', min_count: 3, ...over })
    const list = async (store: string) => must(await w.admin.from('store_peaks').select('weekday, peak_date, min_count').eq('store_id', store), 'picos') as { weekday: number | null; peak_date: string | null; min_count: number }[]

    it('grava de forma atômica e recusa linha inválida sem perder o que havia', async () => {
      const { store } = await newStore(w.admin)
      expect((await w.admin.rpc('replace_peaks', { p_store: store.id, p_rows: [row(), row({ weekday: null, peak_date: '2026-12-24', min_count: 5 })] })).error).toBeNull()
      expect(await list(store.id)).toHaveLength(2)
      for (const bad of [{ peak_date: '2026-12-24' }, { weekday: null }, { start_time: '14:00', end_time: '10:00' }, { min_count: 0 }]) {
        expect((await w.admin.rpc('replace_peaks', { p_store: store.id, p_rows: [row(bad)] })).error).not.toBeNull()
      }
      expect(await list(store.id)).toHaveLength(2)
    })

    it('gestor sem acesso não lê nem grava picos da loja', async () => {
      const { store } = await newStore(w.admin)
      must(await w.admin.from('store_peaks').insert({ store_id: store.id, ...row() }).select('id'), 'criar')
      expect((await w.manager.rpc('replace_peaks', { p_store: store.id, p_rows: [] })).error?.message).toMatch(/permissão/)
      expect(must(await w.manager.from('store_peaks').select('id').eq('store_id', store.id), 'ler')).toEqual([])
      expect((await anonClient().from('store_peaks').select('id')).error).not.toBeNull()
      expect(await list(store.id)).toHaveLength(1)
    })

    it('a nova versão copia o pico da escala, e o da aprovada não muda', async () => {
      // sucede a aprovada do mesmo período (se houver), para não conflitar com ela
      const prior = must(await w.admin.from('schedules').select('id').eq('store_id', w.storeId).eq('status', 'aprovada').limit(1), 'aprovada') as { id: string }[]
      const id = await draft(w.admin, { parentId: prior[0]?.id })
      must(await w.admin.from('schedules').update({ peaks_snapshot: [{ minCount: 3 }], validated_at: new Date().toISOString() }).eq('id', id).select('id'), 'snapshot')
      expect((await w.admin.rpc('approve_schedule', { p_id: id })).error).toBeNull()
      const change = await w.admin.from('schedules').update({ peaks_snapshot: [] }).eq('id', id).select('id')
      expect(change.error !== null || (change.data ?? []).length === 0).toBe(true)
      const rev = must(await w.admin.rpc('create_revision', { p_id: id }), 'versão') as unknown as string
      versionSeq++ // a nova versão usou o próximo número do período
      const copy = must(await w.admin.from('schedules').select('peaks_snapshot').eq('id', rev).single(), 'cópia') as { peaks_snapshot: unknown }
      expect(copy.peaks_snapshot).toEqual([{ minCount: 3 }])
    })
  })

  describe('folguista entre lojas', () => {
    const bangu = async () => (must(await w.admin.from('stores').select('id').eq('code', 'BANGU').single(), 'bangu') as { id: string }).id
    const balconista = async () => (must(await w.admin.from('job_roles').select('id').eq('name', 'Balconista').single(), 'balconista') as { id: string }).id
    type Ctx = { floaters: { id: string; full_name: string; phone?: unknown; notes?: unknown; cover_store_ids: string[]; fixed: { weekday: number; store_id: string }[]; roles: { department_id: string; job_role_id: string }[] }[] }
    const context = async (c: SupabaseClient, store: string) => must(await c.rpc('floater_context', { p_store: store, p_from: '2026-01-05', p_to: '2026-01-11' }), 'contexto') as unknown as Ctx

    it('só administrador configura; dia fixo precisa ser numa loja coberta ou na origem', async () => {
      const [b, emp, bal] = [await bangu(), w.empIds[0] as string, await balconista()]
      const denied = await w.manager.rpc('set_floater', { p_employee: emp, p_stores: [b], p_fixed: [], p_roles: [] })
      expect(denied.error?.message).toMatch(/administradores/)
      const other = await newStore(w.admin)
      const bad = await w.admin.rpc('set_floater', { p_employee: emp, p_stores: [b], p_fixed: [{ weekday: 1, store_id: other.store.id }], p_roles: [] })
      expect(bad.error?.message).toMatch(/dia fixo/i)
      const home = await w.admin.rpc('set_floater', { p_employee: emp, p_stores: [w.storeId], p_fixed: [], p_roles: [] })
      expect(home.error?.message).toMatch(/origem/i)
      const ok = await w.admin.rpc('set_floater', { p_employee: emp, p_stores: [b], p_fixed: [{ weekday: 1, store_id: b }], p_roles: [{ department_id: w.deptId, job_role_id: bal }] })
      expect(ok.error).toBeNull()
    })

    it('gestor da loja coberta vê só o necessário do folguista; sai da lista quando a loja deixa de ser coberta', async () => {
      const [b, emp] = [await bangu(), w.empIds[0] as string]
      must(await w.admin.rpc('set_floater', { p_employee: emp, p_stores: [b], p_fixed: [{ weekday: 1, store_id: b }], p_roles: [] }), 'configurar')
      const seen = (await context(w.manager, b)).floaters.find((f) => f.id === emp)
      expect(seen?.cover_store_ids).toEqual([b])
      expect(seen?.fixed).toEqual([{ weekday: 1, store_id: b }])
      expect(seen && ('phone' in seen || 'notes' in seen)).toBe(false)
      expect((await w.manager.from('employees').select('id').eq('id', emp)).data).toEqual([]) // a tabela continua fechada
      const strange = await w.manager.rpc('floater_context', { p_store: w.storeId, p_from: '2026-01-05', p_to: '2026-01-11' })
      expect(strange.error?.message).toMatch(/permissão/)
      must(await w.admin.rpc('set_floater', { p_employee: emp, p_stores: [], p_fixed: [], p_roles: [] }), 'remover')
      expect((await context(w.manager, b)).floaters.find((f) => f.id === emp)).toBeUndefined()
    })

    it('a escala da loja coberta aceita o folguista e recusa quem não a cobre', async () => {
      const [b, floater, other] = [await bangu(), w.empIds[0] as string, w.empIds[1] as string]
      must(await w.admin.rpc('set_floater', { p_employee: floater, p_stores: [b], p_fixed: [], p_roles: [] }), 'configurar')
      const sch = must(await w.admin.from('schedules').insert({ store_id: b, period_start: '2030-03-04', period_end: '2030-03-10', version: 1, rules_snapshot: RULES_OK as never }).select('id').single(), 'escala') as { id: string }
      const row = (employee_id: string) => ({ schedule_id: sch.id, employee_id, employee_name: 'X', date: '2030-03-04', kind: 'folga' })
      expect((await w.admin.from('schedule_entries').insert(row(floater))).error).toBeNull()
      expect((await w.admin.from('schedule_entries').insert(row(other))).error?.message).toMatch(/pertencer à loja/)
      const away = await w.admin.from('schedule_entries').insert({ ...row(floater), date: '2030-03-05', kind: 'outra_loja', note: 'VK' })
      expect(away.error).toBeNull()
      // não deixa escala na loja do gestor (outros testes contam com ela vazia)
      must(await w.admin.from('schedules').delete().eq('id', sch.id).select('id'), 'apagar escala')
      must(await w.admin.rpc('set_floater', { p_employee: floater, p_stores: [], p_fixed: [], p_roles: [] }), 'limpar')
    })

    it('aprovação: folguista em duas lojas só conflita se trabalhar nas duas no mesmo dia', async () => {
      const A = await newStore(w.admin)
      const B = await newStore(w.admin)
      const C = await newStore(w.admin)
      const fl = await newEmployee(w.admin, A.store.id, A.shift.id, 'Folguista Aprovação')
      must(await w.admin.rpc('set_floater', { p_employee: fl, p_stores: [B.store.id, C.store.id], p_fixed: [], p_roles: [] }), 'configurar')
      const approved = async (st: { store: { id: string }; shift: { id: string } }, days: [string, string][]) => {
        const sch = must(await w.admin.from('schedules').insert({ store_id: st.store.id, ...PERIOD, version: 1, rules_snapshot: RULES_OK as never }).select('id').single(), 'escala') as { id: string }
        const rows = days.map(([date, kind]) => ({ schedule_id: sch.id, employee_id: fl, employee_name: 'F', date, kind, ...(kind === 'trabalho' ? { shift_id: st.shift.id, start_minutes: 420, end_minutes: 984, break_minutes: 60 } : {}) }))
        must(await w.admin.from('schedule_entries').insert(rows), 'entradas')
        must(await w.admin.from('schedules').update({ validated_at: new Date().toISOString() }).eq('id', sch.id).select('id'), 'validar')
        return w.admin.rpc('approve_schedule', { p_id: sch.id })
      }
      expect((await approved(B, [['2026-01-05', 'trabalho'], ['2026-01-06', 'folga']])).error).toBeNull()
      // origem: "Em outra loja" na segunda e trabalho na terça → sem conflito
      expect((await approved(A, [['2026-01-05', 'outra_loja'], ['2026-01-06', 'trabalho']])).error).toBeNull()
      // outra loja coberta com trabalho na mesma segunda → conflito
      expect((await approved(C, [['2026-01-05', 'trabalho']])).error?.message).toMatch(/conflita/)
    })

    it('gerar e salvar a loja coberta (como o gestor dela) grava o folguista só no dia usado', async () => {
      const [b, floater] = [await bangu(), w.empIds[0] as string]
      must(await w.admin.rpc('set_floater', { p_employee: floater, p_stores: [b], p_fixed: [{ weekday: 1, store_id: b }], p_roles: [] }), 'configurar')
      const range = { start: '2030-03-04', end: '2030-03-10' }
      const raw = must(await w.manager.rpc('floater_context', { p_store: b, p_from: range.start, p_to: range.end }), 'contexto')
      const fl = applyFloaters(raw as unknown as FloaterContext, b, range)
      const shifts = (must(await w.manager.from('shifts').select('*').eq('store_id', b).eq('active', true), 'turnos') as Parameters<typeof toShift>[0][]).map(toShift)
      // sem cobertura cadastrada aqui: o folguista só vai no dia fixo (terça)
      const r = generateSchedule({ employees: fl.employees, shifts, rules: [makeRule()], absences: fl.absences, coverages: [], history: [], external: fl.external, periodStart: range.start, periodEnd: range.end })
      const sch = must(await w.admin.from('schedules').insert({ store_id: b, period_start: range.start, period_end: range.end, version: 1, rules_snapshot: RULES_OK as never }).select('id').single(), 'escala') as { id: string }
      try {
        const rows = r.entries.map((e) => ({ employee_id: e.employeeId, employee_name: 'Folguista', date: e.date, kind: e.kind, shift_id: e.shiftId ?? null, start_minutes: e.start ?? null, end_minutes: e.end ?? null, break_minutes: e.breakMinutes ?? null }))
        expect((await w.manager.rpc('replace_schedule_entries', { p_schedule: sch.id, p_entries: rows })).error).toBeNull()
        const saved = must(await w.manager.from('schedule_entries').select('date, kind').eq('schedule_id', sch.id).eq('kind', 'trabalho'), 'lidas') as { date: string }[]
        expect(saved.map((x) => x.date)).toEqual(['2030-03-05'])
      } finally {
        must(await w.admin.from('schedules').delete().eq('id', sch.id).select('id'), 'apagar escala')
        must(await w.admin.rpc('set_floater', { p_employee: floater, p_stores: [], p_fixed: [], p_roles: [] }), 'limpar')
      }
    })
  })

  describe('meu perfil', () => {
    const me = async (c: SupabaseClient) => {
      const id = (await c.auth.getUser()).data.user?.id ?? ''
      return must(await w.admin.from('profiles').select('full_name, role, active').eq('id', id).single(), 'perfil') as { full_name: string; role: string; active: boolean }
    }

    it('a pessoa troca o próprio nome; perfil e situação não mudam', async () => {
      const before = await me(w.manager)
      try {
        expect((await w.manager.rpc('update_my_profile', { p_full_name: '  Gestora Renomeada  ' })).error).toBeNull()
        expect(await me(w.manager)).toEqual({ ...before, full_name: 'Gestora Renomeada' })
      } finally {
        must(await w.manager.rpc('update_my_profile', { p_full_name: before.full_name }), 'restaurar')
      }
    })

    it('recusa nome vazio ou longo demais, com mensagem', async () => {
      expect((await w.manager.rpc('update_my_profile', { p_full_name: ' ' })).error?.message).toMatch(/entre 2 e 80/)
      expect((await w.manager.rpc('update_my_profile', { p_full_name: 'x'.repeat(81) })).error?.message).toMatch(/entre 2 e 80/)
    })

    it('visitante sem login não usa a função', async () => {
      expect((await anonClient().rpc('update_my_profile', { p_full_name: 'Invasor' })).error).not.toBeNull()
    })
  })

  describe('usuários: criação pelo app e proteção do último administrador', () => {
    const uid = async (c: SupabaseClient) => (await c.auth.getUser()).data.user?.id ?? ''
    const create = async (c: SupabaseClient, body: Record<string, unknown>) => {
      const { data, error } = await c.functions.invoke('create-user', { body })
      const res = (error as { context?: Response } | null)?.context
      return { status: res?.status ?? 200, data: data as { id?: string } | null, message: res ? ((await res.json()) as { error?: string }).error ?? '' : '' }
    }
    const person = () => ({ email: `u${rand()}@demo.local`.toLowerCase(), password: 'senha-forte-123', full_name: 'Pessoa Teste', role: 'manager', store_ids: [w.storeId] })

    it('o último administrador ativo não pode ser rebaixado nem desativado', async () => {
      const id = await uid(w.admin)
      for (const patch of [{ role: 'manager' }, { active: false }]) {
        const r = await w.admin.from('profiles').update(patch).eq('id', id).select()
        expect(r.error?.message).toMatch(/último administrador/)
      }
      const me = must(await w.admin.from('profiles').select('role, active').eq('id', id).single(), 'perfil')
      expect(me).toEqual({ role: 'admin', active: true })
    })

    it('com outro administrador ativo, um deles pode voltar a gestor', async () => {
      const id = await uid(w.manager)
      must(await w.admin.from('profiles').update({ role: 'admin' }).eq('id', id).select(), 'promover')
      const back = await w.admin.from('profiles').update({ role: 'manager' }).eq('id', id).select('role')
      expect(back.error).toBeNull()
      expect(back.data).toEqual([{ role: 'manager' }])
    })

    it('administrador cria gestor com loja liberada, e a pessoa consegue entrar', async () => {
      const p = person()
      const r = await create(w.admin, p)
      expect(r.message).toBe('')
      expect(r.data?.id).toBeTruthy()
      const prof = must(await w.admin.from('profiles').select('full_name, role, active').eq('id', r.data?.id ?? '').single(), 'perfil')
      expect(prof).toEqual({ full_name: 'Pessoa Teste', role: 'manager', active: true })
      const c = await loginAs(p.email, p.password)
      const stores = must(await c.from('stores').select('id'), 'lojas') as { id: string }[]
      expect(stores.map((s) => s.id)).toEqual([w.storeId])
    })

    it('gestor e visitante não criam usuários', async () => {
      expect((await create(w.manager, person())).status).toBe(403)
      expect((await create(anonClient(), person())).status).toBe(401)
    })

    it('recusa dados inválidos e e-mail repetido, com mensagem em português', async () => {
      expect((await create(w.admin, { ...person(), password: '123' })).message).toMatch(/senha/i)
      expect((await create(w.admin, { ...person(), email: 'x' })).message).toMatch(/e-mail/i)
      expect((await create(w.admin, { ...person(), role: 'dono' })).status).toBe(400)
      const p = person()
      await create(w.admin, p)
      const again = await create(w.admin, p)
      expect(again.status).toBe(409)
      expect(again.message).toMatch(/já existe/i)
    })

    it('loja inexistente não deixa usuário pela metade', async () => {
      const p = { ...person(), store_ids: ['00000000-0000-0000-0000-00000000dead'] }
      expect((await create(w.admin, p)).status).toBe(400)
      await expect(loginAs(p.email, p.password)).rejects.toThrow()
    })
  })

  describe('feriados e nomes de responsáveis (redesign)', () => {
    it('feriado global é lido por qualquer usuário autenticado; só administrador cria ou remove', async () => {
      const name = 'Feriado teste ' + rand()
      const created = must(await w.admin.from('holidays').insert({ holiday_date: '2030-05-05', name, store_id: null }).select('id').single(), 'criar feriado') as { id: string }
      const seen = must(await w.manager.from('holidays').select('name').eq('id', created.id), 'gestor lê') as { name: string }[]
      expect(seen.map((h) => h.name)).toEqual([name])
      const ins = await w.manager.from('holidays').insert({ holiday_date: '2030-06-06', name: 'Invasor', store_id: null }).select()
      expect(ins.error).not.toBeNull()
      const del = await w.manager.from('holidays').delete().eq('id', created.id).select()
      expect(del.data ?? []).toEqual([])
      expect(must(await w.admin.from('holidays').select('id').eq('id', created.id), 'ainda existe') as unknown[]).toHaveLength(1)
      must(await w.admin.from('holidays').delete().eq('id', created.id).select(), 'limpar')
    })

    it('feriado de uma loja não aparece para gestor sem acesso a ela', async () => {
      const other = await newStore(w.admin)
      const created = must(await w.admin.from('holidays').insert({ holiday_date: '2030-07-07', name: 'Só da outra loja', store_id: other.store.id }).select('id').single(), 'criar') as { id: string }
      expect(must(await w.manager.from('holidays').select('id').eq('id', created.id), 'gestor') as unknown[]).toHaveLength(0)
      expect(must(await w.admin.from('holidays').select('id').eq('id', created.id), 'admin') as unknown[]).toHaveLength(1)
    })

    it('profile_names devolve só o nome de quem criou/aprovou escalas visíveis; nada para estranhos', async () => {
      const id = await draft(w.admin)
      const sch = must(await w.admin.from('schedules').select('created_by').eq('id', id).single(), 'escala') as { created_by: string }
      const adminSees = must(await w.admin.rpc('profile_names', { p_ids: [sch.created_by] }), 'admin') as unknown as { id: string; full_name: string }[]
      expect(adminSees[0]?.full_name).toBeTruthy()
      expect(Object.keys(adminSees[0] ?? {}).sort()).toEqual(['full_name', 'id']) // sem papel, sem situação
      // o gestor não tem acesso à loja desta escala: não enxerga o nome de quem a criou
      const managerSees = must(await w.manager.rpc('profile_names', { p_ids: [sch.created_by] }), 'gestor') as unknown as unknown[]
      expect(managerSees).toEqual([])
      const anon = await anonClient().rpc('profile_names', { p_ids: [sch.created_by] })
      expect(anon.error).not.toBeNull()
    })
  })

  describe('exclusão lógica de turnos e escalas', () => {
    it('turno excluído some da cobertura e dos funcionários, libera o nome e não volta a ser editado', async () => {
      const { store, shift } = await newStore(w.admin)
      const emp = await newEmployee(w.admin, store.id, shift.id, 'Teste Exclusão')
      must(await w.admin.from('employees').update({ allowed_shift_ids: [shift.id] }).eq('id', emp).select(), 'permitir turno')
      must(await w.admin.rpc('replace_coverage', { p_store: store.id, p_rows: [{ weekday: 0, department_id: w.deptId, job_role_id: null, shift_id: shift.id, min_count: 1 }] }), 'cobertura')

      must(await w.admin.rpc('delete_shift', { p_id: shift.id }), 'excluir turno')

      const row = must(await w.admin.from('shifts').select('active, deleted_at').eq('id', shift.id).single(), 'turno') as { active: boolean; deleted_at: string | null }
      expect(row.active).toBe(false)
      expect(row.deleted_at).not.toBeNull()
      expect(must(await w.admin.from('coverage_requirements').select('id').eq('shift_id', shift.id), 'cobertura') as unknown[]).toHaveLength(0)
      const e = must(await w.admin.from('employees').select('default_shift_id, allowed_shift_ids').eq('id', emp).single(), 'func') as { default_shift_id: string | null; allowed_shift_ids: string[] }
      expect(e.default_shift_id).toBeNull()
      expect(e.allowed_shift_ids).toEqual([])
      // o nome "Abertura" pode ser recriado; o excluído não é reativado
      must(await w.admin.from('shifts').insert({ store_id: store.id, name: 'Abertura', start_time: '07:00', end_time: '16:24', break_minutes: 60 }).select(), 'recriar')
      const revive = await w.admin.from('shifts').update({ active: true }).eq('id', shift.id).select()
      expect(revive.error?.message).toMatch(/excluído/)
      // gestor sem acesso à loja não exclui
      const other = await newStore(w.admin)
      const denied = await w.manager.rpc('delete_shift', { p_id: other.shift.id })
      expect(denied.error).not.toBeNull()
    })

    it('rascunho é excluído (some das listas e não aceita edição); aprovada não pode ser excluída', async () => {
      const id = await draft(w.admin)
      must(await w.admin.rpc('delete_schedule', { p_id: id }), 'excluir rascunho')
      const row = must(await w.admin.from('schedules').select('deleted_at').eq('id', id).single(), 'escala') as { deleted_at: string | null }
      expect(row.deleted_at).not.toBeNull()
      const edit = await w.admin.from('schedules').update({ notes: 'x' }).eq('id', id).select()
      expect(edit.error?.message).toMatch(/excluída/)
      const entry = await w.admin.from('schedule_entries').delete().eq('schedule_id', id).select()
      expect(entry.error?.message).toMatch(/excluída/)
      expect((await w.admin.rpc('delete_schedule', { p_id: id })).error).not.toBeNull()

      // aprovada: loja isolada para não conflitar com outras escalas aprovadas do período
      const { store, shift } = await newStore(w.admin)
      const prev = { ...w }
      w.storeId = store.id
      w.shiftId = shift.id
      w.empIds = [await newEmployee(w.admin, store.id, shift.id, 'Del A'), await newEmployee(w.admin, store.id, shift.id, 'Del B')]
      try {
        const approved = await draft(w.admin)
        must(await w.admin.rpc('approve_schedule', { p_id: approved }), 'aprovar')
        const refused = await w.admin.rpc('delete_schedule', { p_id: approved })
        expect(refused.error?.message).toMatch(/histórico/)
      } finally {
        Object.assign(w, prev)
      }

      const otherDraft = await draft(w.admin)
      const denied = await w.manager.rpc('delete_schedule', { p_id: otherDraft })
      expect(denied.error?.message).toMatch(/não encontrada|permissão/)
    })
  })
})
