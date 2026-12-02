import { BookOpen, ChevronDown, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { Card, EmptyState, Input, PageHeader } from '@/components/ui'
import { GLOSSARY, HELP_TOPICS } from './topics'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function HelpPage() {
  const [query, setQuery] = useState('')
  const { hash } = useLocation()
  const q = norm(query.trim())
  const topics = HELP_TOPICS.map((t) => ({
    ...t,
    faq: q ? t.faq.filter((f) => norm(`${f.q} ${f.a}`).includes(q)) : t.faq,
    match: !q || norm(`${t.title} ${t.intro} ${t.steps.join(' ')}`).includes(q),
  })).filter((t) => t.match || t.faq.length > 0)

  // abre e rola até o tópico indicado no endereço (ex.: /ajuda#turnos)
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader icon={BookOpen} title="Ajuda" subtitle="Passo a passo de cada tela e respostas para as dúvidas mais comuns." />
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input aria-label="Buscar na ajuda" placeholder="Buscar: folga fixa, aprovar, déficit…" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {!q && (
        <nav aria-label="Tópicos" className="flex flex-wrap gap-2">
          {HELP_TOPICS.map((t) => (
            <a key={t.id} href={`#${t.id}`} className="rounded-full border border-line bg-white px-3 py-1 text-body hover:border-ink">{t.title}</a>
          ))}
        </nav>
      )}

      {topics.length === 0 && <EmptyState title="Nada encontrado">Tente outra palavra, como "folga", "turno" ou "aprovar".</EmptyState>}

      {topics.map((t) => (
        <Card key={t.id} className="scroll-mt-4 space-y-4">
          <div id={t.id} className="scroll-mt-4">
            <h2 className="text-heading font-semibold">{t.title}</h2>
            <p className="text-body text-muted-strong">{t.intro}</p>
          </div>
          {t.match && (
            <ol className="space-y-2 text-body">
              {t.steps.map((s, i) => (
                <li key={s} className="flex gap-2">
                  <span aria-hidden className="num flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-caption font-semibold text-ink">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          )}
          {t.faq.length > 0 && (
            <div className="divide-y divide-line rounded-control border border-line">
              {t.faq.map((f) => (
                <details key={f.q} className="group" open={!!q}>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-body font-medium hover:bg-surface [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <ChevronDown aria-hidden className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="px-3 pb-3 text-body text-muted-strong">{f.a}</p>
                </details>
              ))}
            </div>
          )}
        </Card>
      ))}

      {!q && (
        <Card>
          <h2 className="mb-3 text-heading font-semibold">Glossário</h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            {GLOSSARY.map((g) => (
              <div key={g.term} className="rounded-control bg-surface p-3">
                <dt className="text-body font-semibold">{g.term}</dt>
                <dd className="text-body text-muted-strong">{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </div>
  )
}
