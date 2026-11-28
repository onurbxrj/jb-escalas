import { useCallback, useEffect, useRef, useState } from 'react'
import { friendlyError } from '@/lib/supabase'

/** Carrega dados assíncronos com estados de carregamento e erro. `deps` controla a recarga. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  const requestRef = useRef(0)
  useEffect(() => {
    fnRef.current = fn
  })

  const reload = useCallback(async () => {
    // só a resposta da chamada mais recente é aplicada (evita sobrescrever dados novos por antigos)
    const id = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const result = await fnRef.current()
      if (id === requestRef.current) setData(result)
    } catch (e) {
      if (id === requestRef.current) setError(friendlyError(e))
    } finally {
      if (id === requestRef.current) setLoading(false)
    }
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void reload(), deps)

  return { data, error, loading, reload }
}
