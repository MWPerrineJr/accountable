import type { UseFormReturn } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Field } from './FormDialog'

// Named as the server names them, so its messages land under the right field.
export type PasswordValues = {
  current_password: string
  password: string
  password_again: string
}

export const NO_PASSWORDS: PasswordValues = {
  current_password: '',
  password: '',
  password_again: '',
}

/** The fields the server can send a message about. */
export const PASSWORD_FIELDS = ['current_password', 'password']

const HINT_ID = 'password-hint'

/** The password someone has now, and the one they choose, typed twice (R34, R35). */
export function PasswordFields({
  form,
  currentLabel,
  currentAutoComplete,
  required,
}: {
  form: UseFormReturn<PasswordValues>
  currentLabel: string
  /**
   * Whether a browser may fill in the password someone has now. On a page that's already signed
   * in it's `new-password`, which asks it not to: whoever is at a stolen laptop would otherwise
   * be given the owner's.
   */
  currentAutoComplete: 'current-password' | 'new-password'
  /** Marks the fields with *, as FormDialog explains to screen readers. */
  required?: boolean
}) {
  const { errors } = form.formState
  return (
    <>
      <Field
        id="current-password"
        label={currentLabel}
        required={required}
        error={errors.current_password?.message}
      >
        <Input
          id="current-password"
          type="password"
          autoComplete={currentAutoComplete}
          aria-invalid={!!errors.current_password}
          aria-describedby={errors.current_password && 'current-password-error'}
          {...form.register('current_password', {
            validate: (value) => value.trim() !== '' || 'Required.',
          })}
        />
      </Field>
      <Field
        id="new-password"
        label="New password"
        required={required}
        error={errors.password?.message}
      >
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          aria-describedby={errors.password ? `new-password-error ${HINT_ID}` : HINT_ID}
          {...form.register('password', {
            validate: (value) => value !== '' || 'Required.',
            deps: 'password_again', // so that putting this one right clears the mismatch
          })}
        />
      </Field>
      <Field
        id="new-password-again"
        label="New password again"
        required={required}
        error={errors.password_again?.message}
      >
        <Input
          id="new-password-again"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password_again}
          aria-describedby={errors.password_again && 'new-password-again-error'}
          {...form.register('password_again', {
            validate: (value, { password }) => value === password || "The passwords don't match.",
          })}
        />
      </Field>
      <p id={HINT_ID} className="text-xs font-medium text-muted-text">
        At least 8 characters.
      </p>
    </>
  )
}
