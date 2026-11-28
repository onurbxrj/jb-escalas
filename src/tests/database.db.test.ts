import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, it } from 'vitest'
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
const RULES_OK = { rules: [{ id: 'r', rhValidated: true }] }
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
})
