import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Panel } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/forms/FormDialog'
import { useAuth } from '@/lib/auth'

/** The wordmark with one panel under it, in the middle of the window. */
export function SignInPanel({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-svh place-content-center justify-items-center gap-6 px-6 py-12">
      <p className="text-xl font-bold tracking-tight">Accountable</p>
      <Panel className="w-[400px] max-w-full">{children}</Panel>
    </main>
  )
}

/** What went wrong, read out by screen readers. */
export function SignInMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-sm font-medium text-alert-text">
      {children}
    </p>
  )
}

type SignInFields = { email: string; password: string }

const required = (value: string) => value.trim() !== '' || 'Required.'

/** The screen in place of every page while signed out (R26). */
export default function SignIn() {
  const auth = useAuth()
  const form = useForm<SignInFields>({ defaultValues: { email: '', password: '' } })
  const { errors, isSubmitting } = form.formState
  const [message, setMessage] = useState<string>()

  const submit = form.handleSubmit(async ({ email, password }) => {
    setMessage(undefined)
    try {
      await auth.signIn(email, password)
    } catch (error) {
      setMessage((error as Error).message)
    }
  })

  return (
    <SignInPanel>
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">Sign in</h1>
      {auth.local && (
        <p className="mt-1 text-xs font-medium text-muted-text">
          Local mode: any email and password will do.
        </p>
      )}
      <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
        <Field id="sign-in-email" label="Email" error={errors.email?.message}>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="username"
            aria-invalid={!!errors.email}
            {...form.register('email', { validate: required })}
          />
        </Field>
        <Field id="sign-in-password" label="Password" error={errors.password?.message}>
          <Input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...form.register('password', { validate: required })}
          />
        </Field>
        {message && <SignInMessage>{message}</SignInMessage>}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </SignInPanel>
  )
}
