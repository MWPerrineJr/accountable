import { addDays } from 'date-fns'
import { useState } from 'react'
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FormState,
  type UseFormReturn,
} from 'react-hook-form'
import { crmApi, type Contact, type Deal, type DealInput, type Stage } from '@/crm/api'
import { RecordCombobox, type ComboOption } from '@/components/RecordCombobox'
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
import { DEFAULT_PROBABILITY, STAGES } from '@/crm/lib/stages'
import { Field, FormDialog, useSaveHandler } from '@/forms/FormDialog'
import { contactOptions, useContacts, useOrganizationOptions } from './options'
import { useOpenings } from '@/forms/useOpenings'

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
const DEFAULT_TERM_MONTHS = 12
const MONTHS_IN_YEAR = 12

type Starting = {
  deal?: Deal
  /** The stage to start with, when adding from a pipeline column. */
  stage?: Stage
  organizationId?: number
  contactId?: number
}

/** What the form starts with: the deal being edited, or a new one with the defaults. */
function dealValues({ deal, stage, organizationId, contactId }: Starting): DealInput {
  if (deal) {
    return {
      name: deal.name,
      organization_id: deal.organization_id,
      contact_id: deal.contact_id,
      stage: deal.stage,
      value_usd: deal.value_usd,
      term_months: deal.term_months,
      probability: deal.probability,
      close_date: deal.close_date,
    }
  }
  const startStage = stage ?? 'new'
  return {
    name: '',
    organization_id: organizationId ?? null,
    contact_id: contactId ?? null,
    stage: startStage,
    value_usd: 0,
    term_months: DEFAULT_TERM_MONTHS,
    probability: DEFAULT_PROBABILITY[startStage],
    close_date: isoDate(addDays(new Date(), DEFAULT_CLOSE_DAYS)),
  }
}

// Send only what changed, so a stage change can reset the probability (R3).
function changedValues(
  values: DealInput,
  dirtyFields: FormState<DealInput>['dirtyFields'],
): Partial<DealInput> {
  return Object.fromEntries(
    Object.entries(values).filter(([key]) => dirtyFields[key as keyof DealInput]),
  )
}

type DealFormProps = Starting & {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (saved: Deal) => void
}

export function DealForm(props: DealFormProps) {
  return <DealFormDialog key={useOpenings(props.open)} {...props} />
}

function DealFormDialog({ open, onOpenChange, onSaved, ...starting }: DealFormProps) {
  // The deal as it was when the form opened, whatever changes behind it.
  const [deal] = useState(starting.deal)
  const organizationOptions = useOrganizationOptions(open)
  const contacts = useContacts(open)
  const form = useForm<DealInput>({ defaultValues: dealValues(starting) })
  const { isSubmitting, dirtyFields } = form.formState
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)

  const submit = form.handleSubmit(async (values) => {
    let saved: Deal | undefined
    const result = await handleSave(async () => {
      saved = deal
        ? await crmApi.updateDeal(deal.id, {
            ...changedValues(values, dirtyFields),
            seen_updated_at: deal.updated_at,
          })
        : await crmApi.createDeal(values)
    })
    setFormError(result.message)
    if (result.ok && saved) {
      onOpenChange(false)
      onSaved?.(saved)
    }
  })

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={deal ? 'Edit deal' : 'Add deal'}
      onSubmit={submit}
      saving={isSubmitting}
      formError={formError}
    >
      <DealFields form={form} organizationOptions={organizationOptions} contacts={contacts} />
    </FormDialog>
  )
}

function DealFields({
  form,
  organizationOptions,
  contacts,
}: {
  form: UseFormReturn<DealInput>
  organizationOptions: ComboOption[]
  contacts: Contact[]
}) {
  const { errors } = form.formState
  const chosenOrganization = useWatch({ control: form.control, name: 'organization_id' })

  return (
    <>
      <Field id="deal-name" label="Name" required error={errors.name?.message}>
        <Input
          id="deal-name"
          aria-invalid={!!errors.name}
          {...form.register('name', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field
          id="deal-organization"
          label="Organization"
          required
          error={errors.organization_id?.message}
        >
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
                options={contactOptions(contacts, chosenOrganization)}
                value={field.value}
                onChange={field.onChange}
                placeholder={
                  chosenOrganization ? 'Choose a contact' : 'Choose the organization first'
                }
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
        <Field
          id="deal-probability"
          label="Probability of close (%)"
          required
          error={errors.probability?.message}
        >
          <Input
            id="deal-probability"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.probability}
            {...form.register('probability', { valueAsNumber: true })}
          />
        </Field>
        <Field
          id="deal-value"
          label="ACV (US dollars a year)"
          required
          error={errors.value_usd?.message}
        >
          <Input
            id="deal-value"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.value_usd}
            {...form.register('value_usd', { valueAsNumber: true })}
          />
        </Field>
        <Field
          id="deal-term"
          label="Contract term (months)"
          required
          error={errors.term_months?.message}
        >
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
        <DealTcv control={form.control} />
      </div>
    </>
  )
}

/** The total contract value, worked out as the ACV and term are typed. */
function DealTcv({ control }: { control: Control<DealInput> }) {
  const [value, term] = useWatch({ control, name: ['value_usd', 'term_months'] })
  const tcv = Math.round((Number(value) * Number(term)) / MONTHS_IN_YEAR)
  return (
    <div className="grid content-end gap-1.5">
      <span className="text-xs font-medium text-muted-text">TCV</span>
      <span className="num flex h-9 items-center" data-testid="form-tcv">
        {Number.isFinite(tcv) ? formatMoney(tcv) : '–'}
      </span>
    </div>
  )
}
