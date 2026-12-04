import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Checkbox, Field, IconButton, Select } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import type { useLookups } from '@/hooks/useLookups'
import type { FloaterConfig } from '@/services/db'
import { floaterWarnings } from './floaterRules'

/** Seção "Folguista" do cadastro (só administrador): lojas que cobre, funções extras e dias fixos. */
export function FloaterFields({
  value,
  onChange,
  homeStoreId,
  fixedDaysOff,
  lookups,
}: {
  value: FloaterConfig
  onChange: (v: FloaterConfig) => void
  homeStoreId: string
  fixedDaysOff: number[]
  lookups: ReturnType<typeof useLookups>
}) {
  const [on, setOn] = useState(value.storeIds.length > 0)
  const [dept, setDept] = useState('')
  const [role, setRole] = useState('')
  const stores = lookups.stores.filter((s) => s.active && s.id !== homeStoreId)
  const storeName = (id: string) => lookups.stores.find((s) => s.id === id)?.name ?? '—'
  const deptName = (id: string) => lookups.departments.find((d) => d.id === id)?.name ?? '—'
  const roleName = (id: string) => lookups.roles.find((r) => r.id === id)?.name ?? '—'
  const roleOptions = lookups.roles.filter((r) => r.active && (!r.department_id || r.department_id === dept))
  const warnings = on ? floaterWarnings(value, fixedDaysOff) : []

  function toggle(next: boolean) {
    setOn(next)
    if (!next) onChange({ storeIds: [], fixed: [], roles: value.roles })
  }
  function toggleStore(id: string, checked: boolean) {
    const storeIds = checked ? [...value.storeIds, id] : value.storeIds.filter((s) => s !== id)
    // dia fixo numa loja que deixou de ser coberta volta a ser livre
    onChange({ ...value, storeIds, fixed: value.fixed.filter((f) => f.storeId === homeStoreId || storeIds.includes(f.storeId)) })
  }
  function setDay(weekday: number, storeId: string) {
    const fixed = value.fixed.filter((f) => f.weekday !== weekday)
    onChange({ ...value, fixed: storeId ? [...fixed, { weekday, storeId }].sort((a, b) => a.weekday - b.weekday) : fixed })
  }
  function addRole() {
    if (!dept || !role || value.roles.some((r) => r.departmentId === dept && r.jobRoleId === role)) return
    onChange({ ...value, roles: [...value.roles, { departmentId: dept, jobRoleId: role }] })
    setRole('')
  }

  return (
    <fieldset className="rounded-card border border-line p-4">
      <legend className="px-1 text-body font-semibold">Folguista</legend>
      <p className="mb-3 text-caption text-muted-strong">Só o administrador configura. O folguista continua sendo desta loja e cobre folgas nas lojas marcadas.</p>
      <Checkbox checked={on} onChange={(e) => toggle(e.target.checked)} label="Cobre folgas em outras lojas" />

      {on && (
        <div className="mt-4 space-y-4">
          <fieldset>
            <legend className="mb-1 text-body font-medium">Lojas que cobre</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {stores.map((s) => (
                <Checkbox key={s.id} checked={value.storeIds.includes(s.id)} onChange={(e) => toggleStore(s.id, e.target.checked)} label={s.name} />
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-body font-medium">Dias fixos <span className="font-normal text-muted-strong">(livre = o gerador usa onde faltar gente)</span></legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {WEEKDAY_LABELS.map((label, i) => (
                <Field key={label} label={label}>
                  {(id) => (
                    <Select id={id} value={value.fixed.find((f) => f.weekday === i)?.storeId ?? ''} onChange={(e) => setDay(i, e.target.value)} disabled={fixedDaysOff.includes(i)}>
                      <option value="">{fixedDaysOff.includes(i) ? 'Folga fixa' : 'Livre'}</option>
                      <option value={homeStoreId}>{storeName(homeStoreId)} (origem)</option>
                      {value.storeIds.map((s) => <option key={s} value={s}>{storeName(s)}</option>)}
                    </Select>
                  )}
                </Field>
              ))}
            </div>
          </fieldset>
          {warnings.map((w) => <Alert key={w} tone="warn">{w}</Alert>)}
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="mb-1 text-body font-medium">Funções que também cobre <span className="font-normal text-muted-strong">(além da do cadastro, em todas as lojas)</span></legend>
        {value.roles.length === 0 ? (
          <p className="text-caption text-muted-strong">Nenhuma função extra.</p>
        ) : (
          <ul className="mb-2 space-y-1">
            {value.roles.map((r) => (
              <li key={`${r.departmentId}|${r.jobRoleId}`} className="flex items-center justify-between gap-2 rounded-control bg-surface px-3 py-1.5 text-body">
                <span>{roleName(r.jobRoleId)} · {deptName(r.departmentId)}</span>
                <IconButton label={`Remover ${roleName(r.jobRoleId)} de ${deptName(r.departmentId)}`} onClick={() => onChange({ ...value, roles: value.roles.filter((x) => x !== r) })}>
                  <X className="size-4" aria-hidden />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Field label="Setor da função extra">
            {(id) => (
              <Select id={id} value={dept} onChange={(e) => { setDept(e.target.value); setRole('') }}>
                <option value="">Selecione…</option>
                {lookups.departments.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Função extra">
            {(id) => (
              <Select id={id} value={role} onChange={(e) => setRole(e.target.value)} disabled={!dept}>
                <option value="">Selecione…</option>
                {roleOptions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            )}
          </Field>
          <Button onClick={addRole} disabled={!dept || !role}>
            <Plus className="size-4" aria-hidden /> Adicionar função
          </Button>
        </div>
      </fieldset>
    </fieldset>
  )
}
