import { useEffect } from 'react'
import { Segmented } from '@/components/ui'
import type { Shift } from '@/domain/scheduling/types'

/** 'select' abre o painel da célula; 'folga' ou o id de um turno pinta a célula clicada. */
export type BrushValue = string

export function BrushBar({ value, shifts, onChange }: { value: BrushValue; shifts: Shift[]; onChange: (v: BrushValue) => void }) {
  useEffect(() => {
    if (value === 'select') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChange('select')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [value, onChange])
  return (
    <div className="no-print flex flex-wrap items-center gap-2 rounded-card border border-line bg-white p-3 text-body">
      <span className="font-semibold">Pincel</span>
      <div className="max-w-full overflow-x-auto">
        <Segmented
          label="Pincel"
          value={value}
          onChange={onChange}
          options={[{ value: 'select', label: 'Selecionar' }, { value: 'folga', label: 'Folga' }, ...shifts.map((s) => ({ value: s.id, label: s.name }))]}
        />
      </div>
      {value !== 'select' && <span className="text-caption text-muted-strong">Clique nas células para aplicar. Esc volta a selecionar.</span>}
    </div>
  )
}
