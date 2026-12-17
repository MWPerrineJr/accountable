import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { api } from '@/api'
import { FormDialog, useSaveHandler } from './FormDialog'
import {
  NO_PASSWORDS,
  PASSWORD_FIELDS,
  PasswordFields,
  type PasswordValues,
} from './PasswordFields'

/** Changes the signed-in person's own password (R34). Like PersonForm, only there while open. */
export function ChangePasswordForm({
  onClose,
  onSavingChange,
}: {
  onClose: () => void
  onSavingChange: (isSaving: boolean) => void
}) {
  const form = useForm<PasswordValues>({ defaultValues: NO_PASSWORDS })
  const [formError, setFormError] = useState<string>()
  const handleSave = useSaveHandler(form.setError, PASSWORD_FIELDS)

  const submit = form.handleSubmit(async ({ current_password, password }) => {
    const result = await handleSave(() => api.choosePassword(current_password, password))
    setFormError(result.message)
    if (!result.ok) return
    onClose()
    toast.success('Password changed. Your other devices are signed out.')
  })

  return (
    <FormDialog
      open
      onOpenChange={onClose}
      title="Change password"
      onSubmit={submit}
      saving={form.formState.isSubmitting}
      onSavingChange={onSavingChange}
      formError={formError}
    >
      <PasswordFields
        form={form}
        currentLabel="Current password"
        currentAutoComplete="new-password"
        required
      />
    </FormDialog>
  )
}
