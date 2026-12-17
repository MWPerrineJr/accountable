import type { FieldError, UseFormRegisterReturn } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Field } from './FormDialog'

/** The rule for the field: blank is never sent, though the server would refuse it too. */
export const YOUR_PASSWORD_RULES = {
  validate: (value: string) => value.trim() !== '' || 'Required.',
}

/**
 * The manager's own password, which every change to people asks for (R36): being signed in
 * isn't enough, as the laptop may be in someone else's hands.
 */
export function YourPasswordField({
  registration,
  error,
}: {
  registration: UseFormRegisterReturn<'your_password'>
  error?: FieldError
}) {
  return (
    <Field id="your-password" label="Your password" required error={error?.message}>
      <Input
        id="your-password"
        type="password"
        // Not current-password: the browser would fill in a saved one, for whoever is at it.
        autoComplete="new-password"
        aria-invalid={!!error}
        aria-describedby={error ? 'your-password-hint your-password-error' : 'your-password-hint'}
        {...registration}
      />
      <p id="your-password-hint" className="text-xs font-medium text-muted-text">
        To make sure it's you.
      </p>
    </Field>
  )
}
