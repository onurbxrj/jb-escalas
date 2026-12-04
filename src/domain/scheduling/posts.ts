import type { Employee, Entry, Post } from './types'

/** Postos que a pessoa pode ocupar: o do cadastro primeiro, depois os extras (sem repetir). */
export function postsOf(emp: Employee): Post[] {
  const home: Post = { departmentId: emp.departmentId, jobRoleId: emp.jobRoleId }
  const extra = (emp.roles ?? []).filter((p) => !(p.departmentId === home.departmentId && p.jobRoleId === home.jobRoleId))
  return [home, ...extra]
}

/** Posto ocupado no dia: o gravado na entrada, senão o do cadastro. */
export const postOf = (emp: Employee, e: Entry): Post => ({ departmentId: e.departmentId ?? emp.departmentId, jobRoleId: e.jobRoleId ?? emp.jobRoleId })

/** O posto atende a linha de cobertura (setor e, se houver, função)? */
export const postFits = (p: Post, departmentId: string, jobRoleId: string | null) =>
  p.departmentId === departmentId && (jobRoleId === null || p.jobRoleId === jobRoleId)

/** A pessoa tem algum posto que atende a linha? */
export const canFill = (emp: Employee, departmentId: string, jobRoleId: string | null) => postsOf(emp).some((p) => postFits(p, departmentId, jobRoleId))

/** A pessoa pode ocupar este posto? */
export const holds = (emp: Employee, p: Post) => postsOf(emp).some((q) => q.departmentId === p.departmentId && q.jobRoleId === p.jobRoleId)

/** Entrada com o posto do dia: grava setor e função só quando diferem do cadastro. */
export function withPost(emp: Employee, e: Entry, p: Post): Entry {
  if (p.departmentId === emp.departmentId && p.jobRoleId === emp.jobRoleId) return e
  return { ...e, departmentId: p.departmentId, jobRoleId: p.jobRoleId }
}
