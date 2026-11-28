import type { PrintModel } from '@/domain/scheduling/documents'

/** Documento destinado à impressão (A4 paisagem). Somente nome, setor e horários. */
export function PrintSheet({ model }: { model: PrintModel }) {
  return (
    <div className="print-only print-area text-[11px]" aria-hidden>
      <h1 className="text-lg font-bold">{model.title}</h1>
      <p className="mb-2">
        <strong>{model.storeName}</strong> · {model.periodLabel} · {model.versionLabel} · Emitida em {model.issuedLabel} · {model.approvedByLabel}
      </p>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className="border border-slate-400 px-1 py-1 text-left">Funcionário</th>
            {model.days.map((d) => (
              <th key={d.date} className="border border-slate-400 px-1 py-1">
                {d.weekday}
                <br />
                {d.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {model.rows.map((r) => (
            <tr key={r.name + r.department}>
              <td className="border border-slate-400 px-1 py-1">
                {r.name} <span className="text-slate-500">({r.department})</span>
              </td>
              {r.cells.map((c, i) => (
                <td
                  key={i}
                  className={`border border-slate-400 px-1 py-1 text-center ${c === 'Folga' ? 'bg-slate-200' : c === 'Férias' ? 'bg-blue-100' : c === 'Afastamento' ? 'bg-purple-100' : c === 'Indisponível' ? 'bg-amber-100' : ''}`}
                >
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2">
        <strong>Legenda:</strong> {model.legend.map((l) => l.label).join(' · ')}. Horários no formato entrada–saída (intervalo já descontado da jornada).
      </p>
    </div>
  )
}
