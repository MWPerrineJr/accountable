import { useState, type ComponentProps } from 'react'
import { useForm } from 'react-hook-form'
import { api, type Person, type PersonWithPassword } from '@/api'
import { displayName } from '@/lib/people'
import { FormDialog, useSaveHandler } from './FormDialog'
import { YOUR_PASSWORD_RULES, YourPasswordField } from './YourPasswordField'

type ConfirmValues = { your_password: string }

/** Asks before a change to someone, and for the manager's own password (R36). */
function ConfirmPersonForm({
  save,
  onClose,
  ...asking
}: {
  save: (values: ConfirmValues) => Promise<void>
  onClose: () => void
} & Pick<
  ComponentProps<typeof FormDialog>,
  'title' | 'description' | 'submitButton' | 'onSavingChange'
>) {
  const form = useForm<ConfirmValues>({ defaultValues: { your_password: '' } })
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, ['your_password'])

  const submit = form.handleSubmit(async (values) => {
    const result = await handleSave(() => save(values))
    setFormError(result.message)
    if (result.ok) onClose()
  })

  return (
    <FormDialog
      open
      onOpenChange={onClose}
      onSubmit={submit}
      saving={form.formState.isSubmitting}
      formError={formError}
      {...asking}
    >
      <YourPasswordField
        registration={form.register('your_password', YOUR_PASSWORD_RULES)}
        error={form.formState.errors.your_password}
      />
    </FormDialog>
  )
}

/** Asks before giving someone a new temporary password, as it signs them out everywhere. */
export function ResetPersonForm({
  person,
  onClose,
  onSavingChange,
  onReset,
}: {
  person: Person
  onClose: () => void
  onSavingChange: (isSaving: boolean) => void
  /** Given their temporary password as soon as the server answers, as when adding someone. */
  onReset: (reset: PersonWithPassword) => void
}) {
  return (
    <ConfirmPersonForm
      title={`Reset ${displayName(person)}'s password?`}
      description="They'll be signed out everywhere. You'll get a temporary password to pass on."
      submitButton={{ label: 'Reset password', savingLabel: 'Resetting…' }}
      save={async (values) => onReset(await api.resetPerson(person.id, values))}
      onClose={onClose}
      onSavingChange={onSavingChange}
    />
  )
}

/** Asks before taking away someone's access. */
export function RemovePersonForm({
  person,
  onClose,
  onSavingChange,
}: {
  person: Person
  onClose: () => void
  onSavingChange: (isSaving: boolean) => void
}) {
  return (
    <ConfirmPersonForm
      title={`Remove ${displayName(person)}?`}
      description={`${displayName(person)} won't be able to sign in. The records they worked on stay.`}
      submitButton={{ label: 'Remove', savingLabel: 'Removing…', variant: 'destructive' }}
      save={(values) => api.removePerson(person.id, values)}
      onClose={onClose}
      onSavingChange={onSavingChange}
    />
  )
}
