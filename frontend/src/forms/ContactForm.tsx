import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { api, type Contact, type ContactInput } from '@/api'
import { STATUS_LABELS } from '@/components/Badges'
import { RecordCombobox } from '@/components/RecordCombobox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Field, FormDialog, useSaveHandler } from './FormDialog'

const FIELDS = ['name', 'organization_id', 'email', 'phone', 'job_title', 'status']

export function ContactForm({
  open,
  onOpenChange,
  contact,
  organizationId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  contact?: Contact
  /** The organization to start with when adding from its page. */
  organizationId?: number
  onSaved?: (saved: Contact) => void
}) {
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: api.organizations, enabled: open })
  const form = useForm<ContactInput>({
    values: {
      name: contact?.name ?? '',
      organization_id: contact?.organization_id ?? organizationId ?? null,
      email: contact?.email ?? '',
      phone: contact?.phone ?? '',
      job_title: contact?.job_title ?? '',
      status: contact?.status ?? 'lead',
    },
  })
  const { errors, isSubmitting } = form.formState
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)

  const submit = form.handleSubmit(async (values) => {
    let saved: Contact | undefined
    const result = await handleSave(async () => {
      saved = contact
        ? await api.updateContact(contact.id, values)
        : await api.createContact(values)
    })
    setFormError(result.message)
    if (result.ok && saved) {
      onOpenChange(false)
      form.reset()
      onSaved?.(saved)
    }
  })

  const options = (organizations.data ?? []).map((o) => ({ id: o.id, label: o.name, detail: o.industry }))

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={contact ? 'Edit contact' : 'Add contact'}
      onSubmit={submit}
      saving={isSubmitting}
      formError={formError}
    >
      <Field id="contact-name" label="Name" required error={errors.name?.message}>
        <Input
          id="contact-name"
          autoFocus
          aria-invalid={!!errors.name}
          {...form.register('name', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <Field id="contact-organization" label="Organization" required error={errors.organization_id?.message}>
        <Controller
          control={form.control}
          name="organization_id"
          rules={{ validate: (v) => v !== null || 'Choose an organization.' }}
          render={({ field }) => (
            <RecordCombobox
              id="contact-organization"
              options={options}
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
    </FormDialog>
  )
}
