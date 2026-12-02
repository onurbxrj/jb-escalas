import { useCallback, useState } from 'react'
import type { Entry } from '@/domain/scheduling/types'

/** Lançamentos em edição com "desfazer" (guarda as 50 últimas versões). */
export function useEntryHistory() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [past, setPast] = useState<Entry[][]>([])

  const change = (next: Entry[]) => {
    setPast((h) => [...h.slice(-49), entries])
    setEntries(next)
  }
  const undo = useCallback(() => {
    setPast((h) => {
      const prev = h[h.length - 1]
      if (!prev) return h
      setEntries(prev)
      return h.slice(0, -1)
    })
  }, [])
  const reset = useCallback((list: Entry[]) => {
    setEntries(list)
    setPast([])
  }, [])

  return { entries, change, undo, reset, canUndo: past.length > 0 }
}
