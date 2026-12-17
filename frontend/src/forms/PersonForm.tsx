import { useState } from 'react'
import { Controller, useForm, type UseFormReturn } from 'react-hook-form'
import { api, type Person, type PersonInput, type PersonWithPassword } from '@/api'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useMe } from '@/lib/me'
import { ROLE_LABELS } from '@/lib/people'
import { Field, FormDialog, useSaveHandler } from './FormDialog'
import { YOUR_PASSWORD_RULES, YourPasswordField } from './YourPasswordField'

type PersonValues = PersonInput & { your_password: string }

/** The fields the server can send a message about. */
const FIELDS = ['name', 'email', 'role', 'your_password']

/**
 * Only what was changed, so saving a new name doesn't put back a role that another manager has
 * changed meanwhile.
 */
function changesTo(person: Person, values: PersonValues) {
  const name = values.name.trim()
  const { role } = values
  return {
    ...(name !== person.name && { name }),
    ...(role !== person.role && { role }),
  }
}

/**
 * Adds someone, or edits the person given. It's there only while it's open, so each opening
 * starts again with the password empty.
 */
export function PersonForm({
  person,
  onClose,
  onSavingChange,
  onAdded,
}: {
  person?: Person
  onClose: () => void
  onSavingChange: (isSaving: boolean) => void
  /**
   * Given someone new and their temporary password, which can't be asked for again. So it's
   * called as soon as the server answers, before the list has been read again.
   */
  onAdded: (added: PersonWithPassword) => void
}) {
  const me = useMe()
  const form = useForm<PersonValues>({
    defaultValues: {
      name: person?.name ?? '',
      email: person?.email ?? '',
      role: person?.role ?? 'rep',
      your_password: '',
    },
  })
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, FIELDS)

  // Not a mutation, here and in the other forms with a password: TanStack Query would keep it
  // in its cache.
  const submit = form.handleSubmit(async (values) => {
    const result = await handleSave(async () => {
      if (person) {
        const { your_password } = values
        await api.updatePerson(person.id, { ...changesTo(person, values), your_password })
      } else {
        onAdded(await api.addPerson(values))
      }
    })
    setFormError(result.message)
    if (result.ok) onClose()
  })

  return (
    <FormDialog
      open
      onOpenChange={onClose}
      title={person ? 'Edit person' : 'Add person'}
      onSubmit={submit}
      saving={form.formState.isSubmitting}
      onSavingChange={onSavingChange}
      formError={formError}
    >
      <PersonFields
        form={form}
        isNew={!person}
        isYou={person?.id === me.id}
        // Someone who hasn't set a name yet can still be given another role.
        needsName={!person || person.name !== ''}
      />
    </FormDialog>
  )
}

function PersonFields({
  form,
  isNew,
  isYou,
  needsName,
}: {
  form: UseFormReturn<PersonValues>
  isNew: boolean
  isYou: boolean
  needsName: boolean
}) {
  const { errors } = form.formState
  // "off" below, so the browser doesn't fill in the manager's own name and email.
  return (
    <>
      <Field id="person-name" label="Name" required={needsName} error={errors.name?.message}>
        <Input
          id="person-name"
          autoComplete="off"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name && 'person-name-error'}
          {...form.register('name', {
            validate: (v) => !needsName || v.trim() !== '' || 'Required.',
          })}
        />
      </Field>
      {isNew && (
        <Field id="person-email" label="Email" required error={errors.email?.message}>
          <Input
            id="person-email"
            type="email"
            autoComplete="off"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email && 'person-email-error'}
            {...form.register('email', { validate: (v) => v.trim() !== '' || 'Required.' })}
          />
        </Field>
      )}
      <Field id="person-role" label="Role" required error={errors.role?.message}>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange} disabled={isYou}>
              <SelectTrigger
                id="person-role"
                className="w-full"
                aria-invalid={!!errors.role}
                aria-describedby={errors.role && 'person-role-error'}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(ROLE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </Field>
      <YourPasswordField
        registration={form.register('your_password', YOUR_PASSWORD_RULES)}
        error={errors.your_password}
      />
    </>
  )
}
