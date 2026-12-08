import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { FormProvider, useFieldArray, useForm, useFormContext } from 'react-hook-form'
import { z } from 'zod'
import { Button, ErrorBox, Input, ModalActions, Skeleton } from '@/components/ui'
import { WEEKDAY_LABELS } from '@/domain/calculations/dates'
import { useAsync } from '@/hooks/useAsync'
import { friendlyError } from '@/lib/supabase'
import { listStoreHours, saveStoreHours } from '@/services/db'
import { checkHours, hourSchema, toHourInput, toHourValues } from './hours'
import type { HourValue } from './hours'

/** Os 7 dias da semana; usar dentro de um FormProvider cujo formulário tem o campo `hours`. */
export function HoursFields() {
  const form = useFormContext<{ hours: HourValue[] }>()
  const { fields } = useFieldArray({ control: form.control, name: 'hours' })
  const errors = form.formState.errors.hours
  const hours = form.watch('hours')

  // copia o horário de segunda (aberta ou fechada) para terça a sexta
  const copyMonday = () => {
    const mon = form.getValues('hours.0')
    for (let i = 1; i <= 4; i++) {
      form.setValue(`hours.${i}.is_open`, mon.is_open, { shouldDirty: true })
      form.setValue(`hours.${i}.open_time`, mon.open_time, { shouldDirty: true })
      form.setValue(`hours.${i}.close_time`, mon.close_time, { shouldDirty: true })
    }
    if (form.formState.isSubmitted) void form.trigger('hours')
  }

  return (
    <fieldset className="rounded-control border border-line p-3">
      <legend className="px-1 text-body font-medium">Horário de funcionamento</legend>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-caption text-muted-strong">Desmarque “Abre” nos dias em que a loja fica fechada.</p>
        <Button size="sm" onClick={copyMonday}>Copiar segunda para terça a sexta</Button>
      </div>
      <div className="space-y-2">
        {fields.map((f, i) => {
          const open = hours[i]?.is_open
          const err = errors?.[i]?.close_time?.message
          return (
            <div key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-2 text-body sm:grid-cols-[6rem_auto_1fr_1fr]">
              <span className={open ? '' : 'text-muted-strong'}>{WEEKDAY_LABELS[i]}</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" aria-label={`Abre ${WEEKDAY_LABELS[i]}`} {...form.register(`hours.${i}.is_open`)} /> Abre
              </label>
              {open ? (
                <>
                  <Input type="time" aria-label={`Abertura ${WEEKDAY_LABELS[i]}`} {...form.register(`hours.${i}.open_time`)} />
                  <div>
                    <Input type="time" aria-label={`Fechamento ${WEEKDAY_LABELS[i]}`} aria-invalid={err ? true : undefined} {...form.register(`hours.${i}.close_time`)} />
                    {err && <p role="alert" className="text-caption text-danger-fg">{err}</p>}
                  </div>
                </>
              ) : (
                <span className="text-muted-strong sm:col-span-2">Fechada</span>
              )}
            </div>
          )
        })}
      </div>
      {errors?.[0]?.is_open?.message && <p role="alert" className="mt-2 text-caption text-danger-fg">{errors[0].is_open.message}</p>}
    </fieldset>
  )
}

const hoursOnly = z.object({ hours: z.array(hourSchema) }).superRefine((v, ctx) => checkHours(v.hours, ctx, ['hours']))

/** Edita só o horário de funcionamento de uma loja (modal da lista e da página da loja). */
export function StoreHoursForm({ storeId, onDone, onCancel }: { storeId: string; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const q = useAsync(() => listStoreHours(storeId), [storeId])
  const form = useForm<{ hours: HourValue[] }>({ resolver: zodResolver(hoursOnly), values: { hours: toHourValues(q.data) } })

  if (q.loading) return <Skeleton className="h-64" />
  if (q.error) return <ErrorBox message={q.error} onRetry={() => void q.reload()} />

  return (
    <FormProvider {...form}>
      <form
        noValidate
        className="space-y-3"
        onSubmit={form.handleSubmit(async (v) => {
          setError(null)
          try {
            await saveStoreHours(storeId, toHourInput(v.hours))
            onDone()
          } catch (e) {
            setError(friendlyError(e))
          }
        })}
      >
        <HoursFields />
        <p className="text-caption text-muted-strong">
          As próximas escalas e a revisão dos rascunhos passam a usar este horário: em dia fechado ninguém é escalado e a cobertura daquele dia é ignorada. Escalas aprovadas não mudam.
        </p>
        {error && <ErrorBox message={error} />}
        <ModalActions>
          <Button onClick={onCancel}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={form.formState.isSubmitting}>
            Salvar horário
          </Button>
        </ModalActions>
      </form>
    </FormProvider>
  )
}
