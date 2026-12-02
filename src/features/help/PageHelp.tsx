import { ChevronDown, Lightbulb } from 'lucide-react'
import { Link } from 'react-router'
import { helpTopic } from './topics'

/** "Como preencher esta tela": passo a passo recolhível + atalho para as dúvidas frequentes. */
export function PageHelp({ topic, title = 'Como preencher esta tela' }: { topic: string; title?: string }) {
  const t = helpTopic(topic)
  if (!t) return null
  return (
    <details className="group mb-4 rounded-control border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <Lightbulb aria-hidden className="size-4 shrink-0 text-muted-strong" />
        <span className="min-w-0 flex-1">
          <span className="text-body font-medium">{title}</span>
          <span className="text-caption text-muted-strong max-sm:block sm:ml-2">{t.intro}</span>
        </span>
        <ChevronDown aria-hidden className="size-4 text-muted-strong transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid grid-cols-1 gap-4 border-t border-line px-4 py-4 md:grid-cols-2">
        <ol className="space-y-2 text-body">
          {t.steps.map((s, i) => (
            <li key={s} className="flex gap-2">
              <span aria-hidden className="num flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-caption font-semibold text-white">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <div className="space-y-2">
          {t.faq.slice(0, 3).map((f) => (
            <div key={f.q} className="rounded-control bg-surface p-3">
              <p className="text-body font-semibold">{f.q}</p>
              <p className="text-body text-muted-strong">{f.a}</p>
            </div>
          ))}
          <Link to={`/ajuda#${t.id}`} className="inline-block text-body font-medium underline">Ver todas as dúvidas</Link>
        </div>
      </div>
    </details>
  )
}
