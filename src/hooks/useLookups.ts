import { listDepartments, listJobRoles, listShifts, listStores } from '@/services/db'
import { useAsync } from './useAsync'

/** Dados auxiliares usados em filtros e formulários (respeitam RLS: gestor vê só suas lojas). */
export function useLookups() {
  const r = useAsync(async () => {
    const [stores, departments, roles, shifts] = await Promise.all([
      listStores(),
      listDepartments(),
      listJobRoles(),
      listShifts(),
    ])
    return { stores, departments, roles, shifts }
  }, [])
  const empty = { stores: [], departments: [], roles: [], shifts: [] }
  return { ...r, ...(r.data ?? empty) }
}
