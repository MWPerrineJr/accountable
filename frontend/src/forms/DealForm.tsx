import { useQuery } from '@tanstack/react-query'
import { addDays } from 'date-fns'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { api, type Deal, type DealInput, type Stage } from '@/api'
import { RecordCombobox } from '@/components/RecordCombobox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatMoney } from '@/lib/money'
import { isoDate } from '@/lib/periods'
import { DEFAULT_PROBABILITY, STAGES } from '@/lib/stages'
import { Field, FormDialog, useSaveHandler } from './FormDialog'

const FIELDS = [
  'name',
  'organization_id',
  'contact_id',
  'stage',
  'value_usd',
  'term_months',
  'probability',
  'close_date',
]
const DEFAULT_CLOSE_DAYS = 30

export function DealForm({
  open,
  onOpenChange,
  deal,
  stage,
  organizationId,
  contactId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  deal?: Deal
  /** The stage to start with, when adding from a pipeline column. */
  stage?: Stage
  organizationId?: number
  contactId?: number
  onSaved?: (saved: Deal) => void
}) {
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: api.organizations, enabled: open })
  const contacts = useQuery({ queryKey: ['contacts'], queryFn: api.contacts, enabled: open })
  const startStage = deal?.stage ?? stage ?? 'new'
  const form = useForm<DealInput>({
    values: {
      name: deal?.name ?? '',
      organization_id: deal?.organization_id ?? organizationId ?? null,
      contact_id: deal?.contact_id ?? contactId ?? null,
      stage: startStage,
      value_usd: deal?.value_usd ?? 0,
      term_months: deal?.term_months ?? 12,
      probability: deal?.probability ?? DEFAULT_PROBABILITY[startStage],
      close_date: deal?.close_date ?? isoDate(addDays(new Date(), DEFAULT_CLOSE_DAYS)),
    },
  })
  const { errors, isSubmitting, dirtyFields } = form.formState
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)
  const chosenOrganization = form.watch('organization_id')
  const [value, term] = form.watch(['value_usd', 'term_months'])

  const submit = form.handleSubmit(async (values) => {
    let saved: Deal | undefined
    const result = await handleSave(async () => {
      if (deal) {
        // Send only what changed, so a stage change can reset the probability (R3).
        const changed = Object.fromEntries(
          Object.entries(values).filter(([key]) => dirtyFields[key as keyof DealInput]),
        )
        saved = await api.updateDeal(deal.id, changed)
      } else {
        saved = await api.createDeal(values)
      }
    })
    setFormError(result.message)
    if (result.ok && saved) {
      onOpenChange(false)
      form.reset()
      onSaved?.(saved)
    }
  })

  const organizationOptions = (organizations.data ?? []).map((o) => ({
    id: o.id,
    label: o.name,
    detail: o.industry,
  }))
  const contactOptions = (contacts.data ?? [])
    .filter((c) => c.organization_id === chosenOrganization)
    .map((c) => ({ id: c.id, label: c.name, detail: c.job_title }))
  const tcv = Math.round((Number(value) * Number(term)) / 12)

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={deal ? 'Edit deal' : 'Add deal'}
      onSubmit={submit}
      saving={isSubmitting}
      formError={formError}
    >
      <Field id="deal-name" label="Name" required error={errors.name?.message}>
        <Input
          id="deal-name"
          autoFocus
          aria-invalid={!!errors.name}
          {...form.register('name', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="deal-organization" label="Organization" required error={errors.organization_id?.message}>
          <Controller
            control={form.control}
            name="organization_id"
            rules={{ validate: (v) => v !== null || 'Choose an organization.' }}
            render={({ field }) => (
              <RecordCombobox
                id="deal-organization"
                options={organizationOptions}
                value={field.value}
                onChange={(id) => {
                  field.onChange(id)
                  // The main contact must work at the deal's organization.
                  if (id !== field.value) form.setValue('contact_id', null, { shouldDirty: true })
                }}
                placeholder="Choose an organization"
                emptyText="No organization matches."
                invalid={!!errors.organization_id}
              />
            )}
          />
        </Field>
        <Field id="deal-contact" label="Main contact" required error={errors.contact_id?.message}>
          <Controller
            control={form.control}
            name="contact_id"
            rules={{ validate: (v) => v !== null || 'Choose a main contact.' }}
            render={({ field }) => (
              <RecordCombobox
                id="deal-contact"
                options={contactOptions}
                value={field.value}
                onChange={field.onChange}
                placeholder={chosenOrganization ? 'Choose a contact' : 'Choose the organization first'}
                emptyText="No contact at this organization matches."
                invalid={!!errors.contact_id}
                disabled={!chosenOrganization}
              />
            )}
          />
        </Field>
        <Field id="deal-stage" label="Stage" required error={errors.stage?.message}>
          <Controller
            control={form.control}
            name="stage"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(next: Stage) => {
                  field.onChange(next)
                  // Show the new stage's default. It isn't sent unless it's changed by hand.
                  form.setValue('probability', DEFAULT_PROBABILITY[next])
                }}
              >
                <SelectTrigger id="deal-stage" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STAGES.map((s) => (
                    <SelectItem key={s.key} value={s.key}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field id="deal-probability" label="Probability of close (%)" required error={errors.probability?.message}>
          <Input
            id="deal-probability"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.probability}
            {...form.register('probability', { valueAsNumber: true })}
          />
        </Field>
        <Field id="deal-value" label="ACV (US dollars a year)" required error={errors.value_usd?.message}>
          <Input
            id="deal-value"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.value_usd}
            {...form.register('value_usd', { valueAsNumber: true })}
          />
        </Field>
        <Field id="deal-term" label="Contract term (months)" required error={errors.term_months?.message}>
          <Input
            id="deal-term"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.term_months}
            {...form.register('term_months', { valueAsNumber: true })}
          />
        </Field>
        <Field id="deal-close" label="Close date" required error={errors.close_date?.message}>
          <Input
            id="deal-close"
            type="date"
            aria-invalid={!!errors.close_date}
            {...form.register('close_date', { required: 'Required.' })}
          />
        </Field>
        <div className="grid content-end gap-1.5">
          <span className="text-xs font-medium text-muted-text">TCV</span>
          <span className="num flex h-9 items-center" data-testid="form-tcv">
            {Number.isFinite(tcv) ? formatMoney(tcv) : '–'}
          </span>
        </div>
      </div>
    </FormDialog>
  )
}
