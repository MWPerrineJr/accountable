import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { crmApi, type Organization, type OrganizationInput } from '@/crm/api'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormDialog, useSaveHandler } from '@/forms/FormDialog'
import { useOpenings } from '@/forms/useOpenings'

const FIELDS = ['name', 'website', 'industry', 'notes']

type OrganizationFormProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  organization?: Pick<Organization, 'id' | 'name' | 'website' | 'industry' | 'notes' | 'updated_at'>
  onSaved?: (saved: Organization) => void
}

export function OrganizationForm(props: OrganizationFormProps) {
  return <OrganizationFormDialog key={useOpenings(props.open)} {...props} />
}

function OrganizationFormDialog({
  open,
  onOpenChange,
  onSaved,
  ...starting
}: OrganizationFormProps) {
  // The organization as it was when the form opened, whatever changes behind it.
  const [organization] = useState(starting.organization)
  const form = useForm<OrganizationInput>({
    defaultValues: {
      name: organization?.name ?? '',
      website: organization?.website ?? '',
      industry: organization?.industry ?? '',
      notes: organization?.notes ?? '',
    },
  })
  const { errors, isSubmitting } = form.formState
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)

  const submit = form.handleSubmit(async (values) => {
    let saved: Organization | undefined
    const result = await handleSave(async () => {
      saved = organization
        ? await crmApi.updateOrganization(organization.id, {
            ...values,
            seen_updated_at: organization.updated_at,
          })
        : await crmApi.createOrganization(values)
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
      title={organization ? 'Edit organization' : 'Add organization'}
      onSubmit={submit}
      saving={isSubmitting}
      formError={formError}
    >
      <Field id="org-name" label="Name" required error={errors.name?.message}>
        <Input
          id="org-name"
          aria-invalid={!!errors.name}
          {...form.register('name', { validate: (v) => v.trim() !== '' || 'Required.' })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="org-industry" label="Industry" error={errors.industry?.message}>
          <Input id="org-industry" {...form.register('industry')} />
        </Field>
        <Field id="org-website" label="Website" error={errors.website?.message}>
          <Input id="org-website" {...form.register('website')} />
        </Field>
      </div>
      <Field id="org-notes" label="Notes" error={errors.notes?.message}>
        <Textarea id="org-notes" rows={3} {...form.register('notes')} />
      </Field>
    </FormDialog>
  )
}
