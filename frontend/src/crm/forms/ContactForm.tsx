import { useState } from 'react'
import { Controller, useForm, type UseFormReturn } from 'react-hook-form'
import { crmApi, type Contact, type ContactInput } from '@/crm/api'
import { STATUS_LABELS } from '@/crm/components/Badges'
import { RecordCombobox, type ComboOption } from '@/components/RecordCombobox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Field, FormDialog, useSaveHandler } from '@/forms/FormDialog'
import { useOrganizationOptions } from './options'
import { useOpenings } from '@/forms/useOpenings'

const FIELDS = ['name', 'organization_id', 'email', 'phone', 'job_title', 'status']

/** What the form starts with: the contact being edited, or a blank new one. */
function contactValues(contact?: Contact, organizationId?: number): ContactInput {
  if (!contact) {
    return {
      name: '',
      organization_id: organizationId ?? null,
      email: '',
      phone: '',
      job_title: '',
      status: 'lead',
    }
  }
  return {
    name: contact.name,
    organization_id: contact.organization_id,
    email: contact.email,
    phone: contact.phone,
    job_title: contact.job_title,
    status: contact.status,
  }
}

type ContactFormProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  contact?: Contact
  /** The organization to start with when adding from its page. */
  organizationId?: number
  onSaved?: (saved: Contact) => void
}

export function ContactForm(props: ContactFormProps) {
  return <ContactFormDialog key={useOpenings(props.open)} {...props} />
}

function ContactFormDialog({ open, onOpenChange, onSaved, ...starting }: ContactFormProps) {
  // The contact as it was when the form opened, whatever changes behind it.
  const [contact] = useState(starting.contact)
  const organizationOptions = useOrganizationOptions(open)
  const form = useForm<ContactInput>({
    defaultValues: contactValues(contact, starting.organizationId),
  })
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)

  const submit = form.handleSubmit(async (values) => {
    let saved: Contact | undefined
    const result = await handleSave(async () => {
      saved = contact
        ? await crmApi.updateContact(contact.id, { ...values, seen_updated_at: contact.updated_at })
        : await crmApi.createContact(values)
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
      title={contact ? 'Edit contact' : 'Add contact'}
      onSubmit={submit}
      saving={form.formState.isSubmitting}
      formError={formError}
    >
      <ContactFields form={form} organizationOptions={organizationOptions} />
    </FormDialog>
  )
}

function ContactFields({
  form,
  organizationOptions,
}: {
  form: UseFormReturn<ContactInput>
  organizationOptions: ComboOption[]
}) {
  const { errors } = form.formState
  return (
    <>
      <Field id="contact-name" label="Name" required error={errors.name?.message}>
        <Input
          id="contact-name"
          aria-invalid={!!errors.name}
          {...form.register('name', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <Field
        id="contact-organization"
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
              id="contact-organization"
              options={organizationOptions}
              value={field.value}
              onChange={field.onChange}
              placeholder="Choose an organization"
              emptyText="No organization matches."
              invalid={!!errors.organization_id}
            />
          )}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="contact-title" label="Job title" error={errors.job_title?.message}>
          <Input id="contact-title" {...form.register('job_title')} />
        </Field>
        <Field id="contact-status" label="Status" required error={errors.status?.message}>
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="contact-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
        <Field id="contact-email" label="Email" error={errors.email?.message}>
          <Input id="contact-email" type="email" {...form.register('email')} />
        </Field>
        <Field id="contact-phone" label="Phone" error={errors.phone?.message}>
          <Input id="contact-phone" type="tel" {...form.register('phone')} />
        </Field>
      </div>
    </>
  )
}
