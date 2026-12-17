import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { api, ApiError, type Person } from '@/api'
import { Button } from '@/components/ui/button'
import { showFieldErrors } from '@/forms/FormDialog'
import {
  NO_PASSWORDS,
  PASSWORD_FIELDS,
  PasswordFields,
  type PasswordValues,
} from '@/forms/PasswordFields'
import { useAuth } from '@/lib/auth'
import { ME_KEY, useMe } from '@/lib/me'
import { SignInMessage, SignInPanel } from './SignIn'

/** The screen in place of every page for someone just added or reset, until they choose (R35). */
export default function ChoosePassword() {
  const me = useMe()
  const { signOut } = useAuth()
  const queryClient = useQueryClient()
  const form = useForm<PasswordValues>({ defaultValues: NO_PASSWORDS })
  const { isSubmitting } = form.formState
  const [message, setMessage] = useState<string>()

  const submit = form.handleSubmit(async ({ current_password, password }) => {
    setMessage(undefined)
    // Not a mutation: TanStack Query would keep the passwords in its cache.
    try {
      await api.choosePassword(current_password, password)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      setMessage(showFieldErrors(error, form.setError, PASSWORD_FIELDS))
      // They may have chosen already: the answer was lost, or they did it in another tab.
      void queryClient.invalidateQueries({ queryKey: ME_KEY })
      return
    }
    // Opens the app even if asking who they are fails next. The id is checked because someone
    // else may have signed in by the time a slow save is answered.
    queryClient.setQueryData<Person>(ME_KEY, (current) =>
      current?.id === me.id ? { ...current, must_change_password: false } : current,
    )
    await queryClient.invalidateQueries({ queryKey: ME_KEY })
  })

  return (
    <SignInPanel>
      <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.015em]">
        Choose your password
      </h1>
      <form onSubmit={submit} noValidate className="mt-5 grid gap-4">
        <PasswordFields
          form={form}
          currentLabel="Temporary password"
          currentAutoComplete="current-password"
        />
        {message && <SignInMessage>{message}</SignInMessage>}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Save password'}
        </Button>
      </form>
      <div className="mt-2 text-center">
        <Button variant="link" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </SignInPanel>
  )
}
